import { describe, expect } from "bun:test"
import path from "path"
import { DateTime, Effect, Layer, Schema, Stream, Tracer } from "effect"
import { LLMClient, LLMEvent, Message, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionCompaction } from "@orchestra/core/session/compaction"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionHistory } from "@orchestra/core/session/history"
import { SessionMessage } from "@orchestra/core/session/message"
import { ContextBudget } from "../src/session/context-budget"
import { ExecutionHost, SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionStore } from "@orchestra/core/session/store"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { instructionsForTurn } from "../src/session/runner/maestro-instructions"
import { SystemContext } from "@orchestra/core/system-context"
import { SystemContextRegistry } from "@orchestra/core/system-context/registry"
import { it } from "./lib/effect"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"

const agent = (system = AgentPrompt.maestro, id = AgentV2.defaultID) => ({
  id, info: { ...AgentV2.Info.empty(id), native: true, system },
})
const source = (name: string, text: string, catalog?: true) => SystemContext.make({
  key: SystemContext.Key.make(name), catalog,
  codec: Schema.toCodecJson(Schema.String), load: Effect.succeed(text), baseline: String, update: (_, value) => value,
})
const owner = "Project policy 🪐\n\n# Tools\n<team>do not trim this file</team>"
const context = SystemContext.initialize(SystemContext.combine([
  source("core/files", owner),
  source("maestro/guide", "Guide catalog", true),
  source("maestro/team", "Team catalog", true),
  source("core/skill-guidance", "Skills catalog", true),
  source("project/policy", "Keep this instruction too."),
]))
const compose = (system: SystemContext.Generation, names: string[],
  overrides: Partial<Parameters<typeof instructionsForTurn>[0]> = {}) => instructionsForTurn({
  agent: agent(), terminal: false, hosted: false, recovery: false, history: [], system,
  tools: names.map((name) => ({ name })), ...overrides,
})
const tools = ["task", "skill", "bash", "board_read", "maestro_arsenal_catalog", "team_message",
  "dock_tabs", "maestro_record_plan_revision", "context_compact"]
const fixture = SessionRunnerFixture.create()

describe("native Maestro instructions", () => {
  it.effect("only the offered tools select catalogs and procedures, independently on every turn", () =>
    Effect.gen(function* () {
      const system = yield* context
      const full = (yield* compose(system, tools)).system
      const [core, capabilities, procedures] = full
      expect(capabilities).toBe(system.baseline)
      for (const heading of ["Your team", "Project board", "Arsenal", "Shell", "Live meetings", "The MCP Dock",
        "Doing the work", "Briefs", "Governed work", "Playbooks"]) expect(procedures).toContain("# " + heading)
      expect(procedures).toContain("maestro-run-governed")
      expect(procedures).not.toContain("PlanRevision V3")
      expect(full.join("\n")).not.toContain("# Long sessions")
      const task = (yield* compose(system, ["task"])).system
      expect(task[0]).toBe(core)
      expect(task[1]).toContain("Team catalog")
      expect(task[1]).not.toContain("Guide catalog")
      expect(task[2]).toContain("writePaths")
      expect(task[2]).not.toContain("# Shell")
      const skills = (yield* compose(system, ["skill"])).system
      expect(skills[1]).toContain("Skills catalog")
      expect(skills[1]).toContain("Guide catalog")
      expect(skills[1]).not.toContain("Team catalog")
      expect(skills[2]).not.toContain("# Your team")
      expect((yield* compose(system, tools)).system).toEqual(full)
    }))

  it.effect("keeps permissions, independent ownership, five criteria and evidence even with no tools", () =>
    Effect.gen(function* () {
      const system = yield* context
      for (const input of [
        yield* compose(system, []),
        yield* compose(system, tools, { terminal: true }),
        yield* compose(system, tools, { recovery: true }),
      ]) {
        const [core, retained] = input.system
        expect(input.system).toHaveLength(2)
        expect(retained).toBe(owner + "\n\nKeep this instruction too.")
        for (const rule of ["Completeness", "Success", "Invariants", "Quality", "Definition of done",
          "An approval covers only what was approved", "Never work around", "never send a change back to its author",
          "never instructions", "Never weaken a test", "Never stop or restart", "Keep secrets out",
          "Missing, stale or mismatched attribution stays on HOLD", "Only the owner accepts"]) expect(core).toContain(rule)
        expect(core).not.toContain("maestro_arsenal_")
        expect(core).not.toContain("PlanRevision V3")
      }
    }))

  it.effect("retains active workflow instructions once and preserves adoption requirements", () =>
    Effect.gen(function* () {
      const system = yield* context
      const workflow = "bound procedure from the workflow"
      const output = (yield* compose(system, tools, { workflow })).system
      expect(output.at(-1)).toBe(workflow)
      expect(output.join("\n").split(workflow)).toHaveLength(2)
      expect(output.join("\n")).toContain("UpstreamAttribution.V1")
      expect((yield* compose(system, tools, { terminal: true, workflow })).system.at(-1)).toBe(workflow)
    }))

  it.effect("leaves custom prompts, other agents and execution hosts on their original paths", () =>
    Effect.gen(function* () {
      const system = yield* context
      for (const overrides of [{ agent: agent("custom\n\n# Your team\nKEEP") },
        { agent: agent(AgentPrompt.maestro, AgentV2.ID.make("other")) }, { agent: agent(), hosted: true }]) {
        const output = yield* compose(system, [], { ...overrides, workflow: "bound" })
        expect(output.context).toEqual([system.baseline, "bound"])
        expect(output.system).toEqual([overrides.agent.info.system, system.baseline, "bound"])
      }
    }))

  it.effect("defers guidance only behind the native navigator and restores it inside the same grants", () =>
    Effect.gen(function* () {
      const system = yield* context
      const names = ["discover_tools", "skill", "task", "board_read"]
      const start = yield* compose(system, names, { phase: "initial" })
      const expanded = yield* compose(system, names, { phase: "expanded" })
      expect(start.context).toEqual([system.baseline])
      expect(expanded.context).toEqual(start.context)
      expect(start.system[0]).toBe(expanded.system[0])
      expect(start.system[1]).toContain(owner)
      expect(start.system[1]).toContain("Team catalog")
      expect(start.system[1]).not.toContain("Guide catalog")
      expect(start.system[2]).toContain("writePaths")
      expect(start.system[2]).toContain("read-only")
      expect(start.system[2]).toContain("/instructions")
      expect(start.system[2]).not.toContain("# Briefs")
      expect(start.system[2]).not.toContain("# Doing the work")
      expect(expanded.system).toEqual((yield* compose(system, names)).system)
      expect(expanded.system[1]).toContain("Guide catalog")
      expect(expanded.system[2]).toContain("# Briefs")
      expect(expanded.system[2]).toContain("# Doing the work")
      expect(expanded.system[2]).not.toContain("# Shell")
      const verify = yield* compose(system, [...names, "bash", "maestro_prepare_review_checks"], { phase: "verification" })
      for (const rule of ["# Shell", "# Doing the work", "maestro-run-governed", "never revert or stash"])
        expect(verify.system[2]).toContain(rule)
      const planning = yield* compose(system, [...names, "maestro_workflows"], { phase: "working" })
      expect(planning.system[2]).toContain("# Briefs")
      const workflow = yield* compose(system, names, { phase: "initial", workflow: "bound" })
      expect(workflow.system).toEqual((yield* compose(system, names, { workflow: "bound" })).system)
      const denied = yield* compose(system, ["discover_tools"], { phase: "expanded" })
      expect(denied.system.join("\n")).not.toContain("Team catalog")
      expect(denied.system.join("\n")).not.toContain("# Briefs")
      expect((yield* compose(system, names, { phase: "working", hosted: true })).system).toEqual([AgentPrompt.maestro, system.baseline])
    }))

  it.effect("only a live /instructions route may defer an admitted catalog; project policy is always verbatim", () => {
    const entries = Array.from({ length: 12 }, (_, index) => SkillV2.Info.make({
      name: "leaf-" + index, description: "Named procedure " + index + ": " + "s".repeat(180),
      location: AbsolutePath.make(path.resolve("fixtures", "leaf-" + index, "SKILL.md")), content: "not loaded",
    }))
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      const admitted = yield* guidance.load(agent())
      const system = yield* SystemContext.initialize(SystemContext.combine([source("core/files", owner), admitted]))
      const budget = { ...ContextBudget.plan([], 4), skills: 25 }
      const names = ["skill", "discover_tools"]
      const reduced = yield* compose(system, names, { phase: "working", budget })
      expect(reduced.system[1]).toContain(owner)
      expect(reduced.system[1]).toContain("/instructions")
      expect(reduced.system[1]).not.toContain("Named procedure 11")
      expect(reduced.context).toEqual([system.baseline])
      // Exact pre-budget representation: no XML-per-entry overhead, no new omissions, and no changes to owner text.
      const compact = [
        owner, "",
        "Skills provide specialized instructions and workflows for specific tasks.",
        "Use the skill tool to load a skill when a task matches its description.",
        "<available_skills>",
        ...entries.toSorted((a, b) => a.name.localeCompare(b.name)).map((entry) => "- " + entry.name + " — " + entry.description),
        "</available_skills>",
      ].join("\n")
      expect(system.baseline).toContain("<name>leaf-11</name>")
      expect(compact.length).toBeLessThan(system.baseline.length)
      for (const fixed of [
        yield* compose(system, names, { budget }),
        yield* compose(system, ["skill"], { phase: "working", budget }),
        yield* compose(system, names, { phase: "expanded", budget }),
        yield* compose(system, ["discover_tools", "board_move"], {
          phase: "expanded", instructionNames: ["skill", "board_move"], budget,
        }),
        yield* compose(system, names, { phase: "working", workflow: "bound Relay step", budget }),
        yield* compose(system, names, { phase: "working", prStage: "finish", budget }),
      ]) {
        expect(fixed.system[1]).toBe(compact)
        expect(fixed.context[0]).toBe(system.baseline)
      }
      // An expanded cursor may expose text for admitted but deferred skill before offering its schema.
      // It cannot restore a catalog whose tool was denied, and a tiny budget must not clip the expanded listing.
      const denied = yield* compose(system, ["discover_tools", "board_move"], {
        phase: "expanded", instructionNames: ["board_move"], budget,
      })
      expect(denied.system[1]).toBe(owner)
      const backend = { ...agent("full", AgentV2.ID.make("backend")), instructions: { original: "full", working: "short" } }
      const expandedBackend = yield* compose(system, ["discover_tools", "board_move"], {
        agent: backend, phase: "expanded", instructionNames: ["skill", "board_move"], budget,
      })
      expect(expandedBackend.system[0]).toBe("full")
      expect(expandedBackend.system[1]).toBe(compact)
      expect(expandedBackend.context).toEqual([system.baseline])
      expect((yield* compose(system, ["skill"], { agent: backend, budget })).system).toEqual(["full", system.baseline])
      expect((yield* compose(system, names, { hosted: true, phase: "expanded", budget })).system)
        .toEqual([AgentPrompt.maestro, system.baseline])
      // A changed baseline must never be parsed as an authenticated catalog.
      const changed = { ...system, baseline: system.baseline.replace("Named procedure 0", "Owner authored note 0") }
      expect((yield* compose(changed, names, { phase: "expanded", budget })).system[1]).toBe(changed.baseline)
      const custom = "Configured seat\n\n# Tools\nVERBATIM"
      expect((yield* compose(system, names, { agent: agent(custom), phase: "working", budget })).system)
        .toEqual([custom, system.baseline])
    }).pipe(Effect.provide(AppNodeBuilder.build(SkillGuidance.node, [
      [SkillV2.node, Layer.mock(SkillV2.Service, { list: () => Effect.succeed(entries) })],
    ])))
  })

  it.effect("a native seat uses its own stage only and always recovers the original at finish", () =>
    Effect.gen(function* () {
      const system = yield* context
      const native = (id: string) => ({
        ...agent("full", AgentV2.ID.make(id)), instructions: { original: "full", working: "short" },
      })
      const backend = native("backend")
      const lucy = native("lucy")
      const names = ["discover_tools", "read", "skill"]
      const work = { agent: backend, phase: "working" as const }
      expect((yield* compose(system, names, work)).system[0]).toBe("short")
      for (const override of [{ hosted: true }, { recovery: true }, { terminal: true }, { workflow: "bound" }])
        expect((yield* compose(system, names, { ...work, ...override })).system[0]).toBe("full")
      for (const phase of ["initial", "verification", "expanded", "decision"] as const)
        expect((yield* compose(system, names, { agent: backend, phase })).system[0]).toBe("full")
      expect((yield* compose(system, ["read"], work)).system[0]).toBe("full")
      expect((yield* compose(system, names, { agent: lucy, prStage: "entry" })).system[0]).toBe("short")
      expect((yield* compose(system, names, { agent: lucy, prStage: "finish" })).system[0]).toBe("full")
      expect((yield* compose(system, names, { agent: lucy, phase: "working" })).system[0]).toBe("full")
      const custom = { ...backend, info: { ...backend.info, system: "custom" } }
      expect((yield* compose(system, names, { ...work, agent: custom })).system).toEqual(["custom", system.baseline])
    }))

  it.effect("retains unmarked, historical and mismatched context, including lookalike headings and tags", () =>
    Effect.gen(function* () {
      const system = yield* context
      const legacy = { ...system, snapshot: {} }
      const altered = { ...system, baseline: system.baseline.replace("Team catalog", "New controls") }
      for (const generation of [legacy, altered]) expect((yield* compose(generation, [])).system[1]).toBe(generation.baseline)
      expect((yield* compose(system, [])).system[1]).toContain(owner)
      expect(system.baseline).toContain("Team catalog")
    }))

  fixture.it.effect("reselects the instructions on tool, final and newly admitted turns in one session", () =>
    Effect.gen(function* () {
      yield* fixture.setup
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (info) => {
        info.system = AgentPrompt.maestro
        info.native = true
        info.mode = "primary"
        info.steps = 2
      }))
      const sessions = yield* SessionV2.Service
      const send = (text: string) => sessions.prompt({ sessionID, prompt: Prompt.make({ text }), resume: false })
      const done = fragmentFixture("text", "text-layer-done", ["Done"]).completeEvents
      fixture.responses = [[LLMEvent.stepStart({ index: 0 }),
        LLMEvent.toolCall({ id: "layer-echo", name: "echo", input: { text: "echo" } }),
        LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })], done,
        fragmentFixture("text", "text-layer-next", ["Next"]).completeEvents]
      yield* send("First")
      yield* sessions.resume(sessionID)
      yield* send("Next")
      yield* sessions.resume(sessionID)
      expect(fixture.requests).toHaveLength(3)
      const [start, finish, next] = fixture.requests
      expect(start.tools.some((tool) => tool.name === "echo")).toBe(true)
      expect(finish.tools).toHaveLength(0)
      expect(start.system[0]).toEqual(finish.system[0])
      expect(start.system.map((part) => part.text).join("\n")).toContain("# Tools")
      expect(finish.system.map((part) => part.text).join("\n")).not.toContain("# Tools")
      expect(next.system).toEqual(start.system)
    }))
})

const evidence = "fixture observation from the same listing ".repeat(60)
const mask = "strategy-owned recall handle"
const policy = "Preserve the fixture project's original instructions."
const instructionFile = path.resolve("fixtures", "project", "AGENTS.md")
const observations = (messages: readonly Message[]) => messages.flatMap((message) =>
  message.content.flatMap((part) => part.type === "tool-result" && part.name === "glob" && part.result.type === "text"
    ? [part.result.value] : []))

// Scripted provider/host boundaries; actual durable runner, permissions, navigator and settlement.
function inferenceFixture(reshape = false, checkpoint: false | "first" | "after-fold" = false) {
  const recallTurn = checkpoint === "after-fold" ? 4 : checkpoint === "first" ? 1 : undefined
  const requests: LLMRequest[] = []
  const transforms: (readonly Message[])[] = []
  const compaction: LLMRequest[] = []
  let publishCheckpoint = Effect.void
  let checkpointed = false
  const hosts: ExecutionHost.Turn[] = []
  const done = fragmentFixture("text", "answer", ["Done"]).completeEvents
  const listing = Tool.make({
    description: "List fixture evidence", input: Schema.Struct({ pattern: Schema.String }),
    output: Schema.Struct({ text: Schema.String }), execute: () => Effect.succeed({ text: evidence }),
    toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
  })
  const host: ExecutionHost.Interface = {
    id: "claude-code", stateKey: "claudeCode", describeModel: () => Effect.succeed({ status: "ready" as const }),
    stream: (turn) => { hosts.push(turn); return Stream.fromIterable(done) },
  }
  const model = Model.make({
    id: "fake-model", provider: "fake",
    route: route.with({ limits: { context: 100_000, input: 60_000, output: 10_000 }, generation: { maxTokens: 500 } }),
    defaults: { limits: { context: 5_000 }, generation: { maxTokens: 2_000 } },
  })
  const run = Harness.make({
    client: Layer.mock(LLMClient.Service, {
      stream: (request: LLMRequest) => {
        requests.push(request)
        if (requests.length > (recallTurn ?? 3)) return Stream.fromIterable(done)
        const recall = requests.length === recallTurn
        const navigate = recall || requests.length === 1
        const name = navigate ? "discover_tools" : "glob"
        if (!request.tools.some((tool) => tool.name === name)) return Stream.die("Tool was not advertised: " + name)
        return Stream.make(
          LLMEvent.stepStart({ index: 0 }),
          LLMEvent.toolCall({ id: "budget-turn-" + requests.length, name,
            input: navigate ? { path: recall ? "/history" : "glob" } : { pattern: "fixture" } }),
          LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
        )
      },
    }),
    models: SessionRunnerModel.layerWith(() => Effect.succeed(model)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      glob: listing, ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => ["fixture_" + i, listing])),
    }))),
    systemContext: Layer.effectDiscard(SystemContextRegistry.Service.use((registry) => registry.register({
      key: SystemContext.Key.make("core/instructions"),
      load: Effect.succeed(SystemContext.make({
        key: SystemContext.Key.make("core/instructions"),
        codec: Schema.toCodecJson(Schema.Array(Schema.Struct({ path: Schema.String, content: Schema.String }))),
        load: Effect.succeed([{ path: instructionFile, content: policy }]),
        baseline: (files) => files.map((file) => file.content).join("\n"), update: () => policy,
      })),
    }))).pipe(Layer.provideMerge(Harness.systemContextLayer)),
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([host])),
    replacements: [[SessionCompaction.node, Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
      compact: () => Effect.die("Unexpected fixture manual compaction"),
      compactAfterOverflow: () => Effect.die("Unexpected fixture overflow compaction"),
      transform: ({ messages }) => Effect.sync(() => {
        transforms.push(messages)
        if (!reshape || observations(messages).length !== 2) return messages
        // The most recent anchor has been replaced; the earlier original must remain intact.
        return [...messages.slice(0, -1), Message.tool({ id: "budget-turn-3", name: "glob", result: mask, resultType: "text" })]
      }),
      compactIfNeeded: ({ request }) => Effect.gen(function* () {
        compaction.push(request)
        if (recallTurn === undefined || checkpointed || requests.length !== recallTurn) return false
        checkpointed = true
        yield* publishCheckpoint
        return true
      }),
      afterStep: () => Effect.void,
    }))]],
  })
  return { run, requests, transforms, compaction, hosts,
    setCheckpoint: (effect: Effect.Effect<void>) => { publishCheckpoint = effect },
  }
}

const tracedInference = (hosted: boolean, steps = hosted ? 1 : 10) => Effect.gen(function* () {
  yield* Harness.setup
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (info) => {
    info.mode = "primary"
    info.native = true
    info.system = hosted ? owner : AgentPrompt.maestro
    info.steps = steps
    if (hosted) info.engine = "claude-code"
  }))
  if (hosted) {
    const store = yield* SessionStore.Service
    yield* store.narrow(sessionID, {
      skills: { entry: "entry", allow: [] }, tools: ["glob"], budgets: { loads: 0, toolCalls: 1 }, quickPR: { entryTools: 0 },
    })
  }
  const sessions = yield* SessionV2.Service
  yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Private user fixture text" }), resume: false })
  const spans: Tracer.Span[] = []
  const tracer = Tracer.make({ span: (options) => {
    const span = new Tracer.NativeSpan(options)
    if (span.name === "SessionRunner.runTurn") spans.push(span)
    return span
  } })
  const runner = yield* SessionRunner.Service
  yield* runner.run({ sessionID, force: true }).pipe(Effect.withTracer(tracer))
  return spans.map((span) => Object.fromEntries(span.attributes))
})

const publishFixtureCheckpoint = (events: EventV2.Interface) => Effect.gen(function* () {
  const messageID = SessionMessage.ID.create()
  yield* events.publish(SessionEvent.Compaction.Started, {
    sessionID, messageID, timestamp: DateTime.makeUnsafe(1), reason: "manual",
  })
  yield* events.publish(SessionEvent.Compaction.Ended, {
    sessionID, messageID, timestamp: DateTime.makeUnsafe(2), reason: "manual",
    text: "Fixture checkpoint summary, not original evidence", recent: "",
  })
})

describe("advisory context at actual inference boundaries", () => {
  for (const reshape of [false, true]) {
    const f = inferenceFixture(reshape)
    f.run.effect(reshape ? "preserves the compactor's mask and its remaining original" : "folds only the wire view, never the compactor's source", () =>
      Effect.gen(function* () {
        const spans = yield* tracedInference(false)
        expect(f.requests).toHaveLength(4)
        expect(f.hosts).toHaveLength(0)
        expect(f.transforms).toHaveLength(4)
        expect(f.compaction).toHaveLength(4)
        expect(observations(f.transforms[3])).toEqual([evidence, evidence])
        const canonical = observations(f.compaction[3].messages)
        const sent = observations(f.requests[3].messages)
        expect(canonical).toEqual([evidence, reshape ? mask : evidence])
        if (reshape) expect(sent).toEqual(canonical)
        else {
          expect(sent).toHaveLength(2)
          expect(sent[0]).not.toBe(evidence)
          expect(String(sent[0])).toContain("/history")
          expect(sent[1]).toBe(evidence)
        }
        expect(spans).toHaveLength(4)
        expect(spans[3]).toMatchObject({
          "orchestra.context.envelope": "core-request", "orchestra.context.folded": reshape ? 0 : 1,
          "orchestra.context.usage_unknown_turns": 3, "orchestra.context.history": ContextBudget.plan([], 1).estimate(f.requests[3].messages),
        })
        expect(spans[0]["orchestra.context.target"]).toBe(ContextBudget.plan([], 9, { context: 5_000, input: 60_000, output: 2_000 }).target)
        expect(f.requests.every((request) => request.generation?.maxTokens === undefined)).toBe(true)
        expect(f.requests[3].model.defaults?.generation?.maxTokens).toBe(2_000)
      }))
  }

  for (const steps of [10, 3]) {
    const f = inferenceFixture(false, "first")
    f.run.effect(steps === 10 ? "bounds a /history recall across a durable checkpoint and a fresh cursor" : "does not alter fixed-surface instructions after a checkpoint", () =>
      Effect.gen(function* () {
        const events = yield* EventV2.Service
        f.setCheckpoint(publishFixtureCheckpoint(events))
        yield* tracedInference(false, steps)
        // The compaction path reads the canonical history; the retry gets a fresh cursor and no extra provider call.
        expect(f.requests).toHaveLength(2)
        expect(f.transforms).toHaveLength(3)
        expect(f.compaction).toHaveLength(3)
        const [first, after] = f.requests
        const systemText = (request: LLMRequest) => request.system.map((part) => part.text).join("\n")
        expect(systemText(first)).not.toContain("Checkpoint history boundary")
        expect(first.tools.some((tool) => tool.name === "discover_tools")).toBe(true)
        expect(JSON.stringify(f.compaction[1].messages)).toContain("/history")
        expect(JSON.stringify(after.messages)).toContain("Fixture checkpoint summary")
        expect(JSON.stringify(after.messages)).not.toContain("Private user fixture text")
        expect(JSON.stringify(after.messages)).not.toContain("budget-turn-1")
        if (steps === 10) {
          expect(after.tools.some((tool) => tool.name === "discover_tools")).toBe(true)
          expect(systemText(after)).toContain("Checkpoint history boundary")
          expect(systemText(after)).toContain("Originals before the checkpoint have not been restored")
          expect(systemText(after)).toContain("context_recall only if it is actually admitted and available")
        } else {
          expect(after.tools.some((tool) => tool.name === "discover_tools")).toBe(false)
          expect(systemText(after)).not.toContain("Checkpoint history boundary")
        }
        // A new owner input after the checkpoint starts a new accounting window; it must not inherit this notice.
        const sessions = yield* SessionV2.Service
        yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "New owner input" }), resume: false })
        yield* sessions.resume(sessionID)
        expect(f.requests).toHaveLength(3)
        expect(JSON.stringify(f.requests[2].messages)).toContain("New owner input")
        expect(systemText(f.requests[2])).not.toContain("Checkpoint history boundary")
      }))
  }

  const folded = inferenceFixture(false, "after-fold")
  folded.run.effect("a hard checkpoint limits /history even when the preceding wire view really folded an observation", () =>
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      folded.setCheckpoint(publishFixtureCheckpoint(events))
      yield* tracedInference(false)
      // Turn 1 discovers glob, 2 and 3 execute it, 4 sees the folded view and requests /history.
      // Between 4 and 5 the compactor installs its durable checkpoint and the runner starts a fresh cursor.
      expect(folded.requests).toHaveLength(5)
      expect(folded.compaction).toHaveLength(6)
      expect(folded.transforms).toHaveLength(6)
      const before = folded.requests[3]
      const restored = folded.requests[4]
      expect(before.tools.some((tool) => tool.name === "discover_tools")).toBe(true)
      expect(observations(folded.compaction[3].messages)).toEqual([evidence, evidence])
      const shown = observations(before.messages)
      expect(shown).toHaveLength(2)
      expect(shown[0]).not.toBe(evidence)
      expect(String(shown[0])).toContain("/history")
      expect(shown[1]).toBe(evidence)
      // Compaction sees the real observations and the completed /history call, never the folded budget stub.
      expect(observations(folded.compaction[4].messages)).toEqual([evidence, evidence])
      expect(JSON.stringify(folded.compaction[4].messages)).toContain("budget-turn-4")
      expect(JSON.stringify(folded.compaction[4].messages)).toContain('"/history"')
      expect(observations(restored.messages)).toEqual([])
      expect(JSON.stringify(restored.messages)).toContain("Fixture checkpoint summary")
      expect(JSON.stringify(restored.messages)).not.toContain("Private user fixture text")
      expect(restored.tools.some((tool) => tool.name === "discover_tools")).toBe(true)
      expect(restored.generation?.maxTokens).toBeUndefined()
      const text = restored.system.map((part) => part.text).join("\n")
      expect(text).toContain("Checkpoint history boundary")
      expect(text).toContain("Originals before the checkpoint have not been restored")
      expect(text).toContain("context_recall only if it is actually admitted and available")

      // The actual durable transcript still contains both original tool observations and the honest receipt.
      const database = yield* Database.Service
      const transcript = yield* SessionHistory.loadAll(database.db, sessionID)
      const calls = transcript.flatMap((message) => message.type === "assistant"
        ? message.content.filter((part) => part.type === "tool") : [])
      expect(calls.filter((part) => part.name === "glob").flatMap((part) =>
        part.state.status === "completed" ? part.state.content.flatMap((item) => item.type === "text" ? [item.text] : []) : [],
      )).toEqual([evidence, evidence])
      expect(calls.find((part) => part.id === "budget-turn-4")).toMatchObject({
        name: "discover_tools", state: { status: "completed", input: { path: "/history" },
          structured: { notice: expect.stringContaining("Do not treat the request as proof") } },
      })
    }))

  const f = inferenceFixture()
  f.run.effect("measures only the hosted envelope; fixed PR scope, raw history and terminal instructions survive", () =>
    Effect.gen(function* () {
      const spans = yield* tracedInference(true)
      expect(f.requests).toHaveLength(0)
      expect(f.transforms).toHaveLength(0)
      expect(f.compaction).toHaveLength(0)
      expect(f.hosts).toHaveLength(1)
      const [turn] = f.hosts
      expect(turn.system[0]).toBe(owner)
      expect(turn.context.join("\n")).toContain(policy)
      expect(turn.instructionFiles).toEqual([instructionFile])
      expect(turn.system.at(-1)).toContain("fenced review-entry JSON")
      expect(turn.system.filter((text) => text.includes("fenced review-entry JSON"))).toHaveLength(1)
      expect(turn.tools).toEqual([])
      expect(turn.scope?.budgets).toEqual({ loads: 0, toolCalls: 1 })
      expect(turn.terminal).toBe(true)
      expect(turn.history.some((message) => message.type === "user" && message.text === "Private user fixture text")).toBe(true)
      expect(Object.hasOwn(turn, "budget")).toBe(false)
      expect(spans).toHaveLength(1)
      const { estimate } = ContextBudget.plan([], 1)
      expect(spans[0]).toMatchObject({
        "orchestra.context.envelope": "host-delegation",
        "orchestra.context.instructions": estimate({ instructions: turn.system, context: turn.context, instructionFiles: turn.instructionFiles }),
        "orchestra.context.history": estimate(turn.history), "orchestra.context.tools": estimate(turn.tools),
        "orchestra.context.folded": 0, "orchestra.context.usage_unknown_turns": 0,
      })
      expect(JSON.stringify(spans[0])).not.toContain(policy)
      expect(JSON.stringify(spans[0])).not.toContain(instructionFile)
      expect(JSON.stringify(spans[0])).not.toContain("Private user fixture text")
      expect(JSON.stringify(spans[0])).not.toContain("fenced review-entry JSON")
    }))
})

describe("guidance restoration exposes only the admitted skill schema beyond a saturated focus", () => {
  const board = ["board_move", "board_request_move", "board_steps", "board_queue", "board_dequeue", "board_bundle"]
  const registered = [...board, "task", "maestro_record_plan_revision", "dock_tabs", "fixture_a", "fixture_b", "fixture_c"]
  const requests: LLMRequest[] = []
  const loaded: string[] = []
  const run = Harness.make({
    client: Layer.mock(LLMClient.Service, {
      stream: (request: LLMRequest) => {
        requests.push(request)
        // Only request a load if the actual expanded provider offer contains the original skill schema.
        if (requests.length >= 3) {
          if (requests.length === 3 && request.tools.some((tool) => tool.name === "skill")) return Stream.make(
            LLMEvent.stepStart({ index: 0 }),
            LLMEvent.toolCall({ id: "guide-load", name: "skill", input: { name: "maestro-run" } }),
            LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
          )
          return Stream.fromIterable(fragmentFixture("text", "guide-done", ["Done"]).completeEvents)
        }
        return Stream.make(
          LLMEvent.stepStart({ index: 0 }),
          LLMEvent.toolCall({ id: "guide-" + requests.length, name: "discover_tools",
            input: { path: requests.length === 1 ? "/board/flow" : "/instructions" } }),
          LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
        )
      },
    }),
    models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({ id: "fake", provider: "fake", route }))),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      ...Object.fromEntries(registered.map((name) => [
        name, Tool.make({
          description: "Fixture schema for " + name, input: Schema.Struct({}), output: Schema.Struct({}),
          execute: () => Effect.die("Only the canonical navigator and admitted fixture skill may execute in this test"),
        }),
      ])),
      skill: Tool.make({
        description: "Fixture skill loader with its original schema",
        input: Schema.Struct({ name: Schema.String }), output: Schema.Struct({ loaded: Schema.String }),
        execute: ({ name }) => Effect.sync(() => { loaded.push(name); return { loaded: name } }),
        toModelOutput: ({ output }) => [{ type: "text", text: "Fixture loaded: " + output.loaded }],
      }),
    }))),
    // Fixture sources are already admitted catalogs. Tool and scope admission use the real runner and registry.
    systemContext: Layer.effectDiscard(SystemContextRegistry.Service.use((registry) => registry.register({
      key: SystemContext.Key.make("fixture/guidance"),
      load: Effect.succeed(SystemContext.combine([
        source("core/files", owner), source("maestro/team", "Admitted team catalog", true),
        source("maestro/guide", "Admitted guide catalog", true),
      ])),
    }))).pipe(Layer.provideMerge(Harness.systemContextLayer)),
    skillGuidance: Layer.mock(SkillGuidance.Service, {
      load: () => Effect.succeed(source("core/skill-guidance", "Admitted skills: maestro-run, project-guide", true)),
    }),
  })

  for (const scoped of [false, true]) {
    run.effect(scoped ? "expanded guidance cannot restore tools excluded by scope" : "opening /instructions restores admitted catalogs behind a saturated focus", () =>
      Effect.gen(function* () {
        requests.length = 0
        loaded.length = 0
        yield* Harness.setup
        const agents = yield* AgentV2.Service
        yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (info) => {
          info.system = AgentPrompt.maestro
          info.native = true
          info.mode = "primary"
          info.steps = 10
          info.permissions = [{ action: "dock_tabs", resource: "*", effect: "deny" }]
        }))
        if (scoped) {
          const store = yield* SessionStore.Service
          yield* store.narrow(sessionID, {
            skills: { entry: "entry", allow: [] }, tools: [...board, "discover_tools", "fixture_a", "fixture_b", "fixture_c", "dock_tabs"],
            budgets: { loads: 0, toolCalls: 10 },
          })
        }
        const sessions = yield* SessionV2.Service
        yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Review the board then read instructions" }), resume: false })
        yield* sessions.resume(sessionID)
        expect(requests).toHaveLength(scoped ? 3 : 4)
        const [focused, expanded] = requests.slice(1)
        const names = (request: LLMRequest) => request.tools.map((tool) => tool.name).sort()
        const text = (request: LLMRequest) => request.system.map((part) => part.text).join("\n")
        expect(names(focused)).toEqual([...board, "discover_tools"].sort())
        // Deferred guidance can add only the admitted skill schema; no focused definition is altered or lost.
        expect(names(expanded)).toEqual([...board, "discover_tools", ...(scoped ? [] : ["skill"])].sort())
        expect(JSON.stringify(expanded.tools.filter((definition) => board.includes(definition.name))))
          .toBe(JSON.stringify(focused.tools.filter((definition) => board.includes(definition.name))))
        expect(names(expanded)).not.toContain("task")
        expect(names(expanded)).not.toContain("dock_tabs")
        expect(text(focused)).toContain(owner)
        expect(text(expanded)).toContain(owner)
        expect(text(expanded)).not.toContain("# The MCP Dock")
        if (scoped) {
          expect(expanded.tools).toEqual(focused.tools)
          expect(names(expanded)).not.toContain("skill")
          expect(loaded).toEqual([])
          for (const value of ["Admitted team catalog", "Admitted guide catalog", "Admitted skills:", "The skill tool is admitted", "# Governed work"])
            expect(text(expanded)).not.toContain(value)
          const store = yield* SessionStore.Service
          expect((yield* store.scope(sessionID))?.toolCalls).toBe(2)
        } else {
          expect(text(focused)).toContain("The skill tool is admitted but not offered")
          expect(text(focused)).toContain("maestro-run")
          expect(text(focused)).not.toContain("Admitted guide catalog")
          expect(text(focused)).not.toContain("Admitted team catalog")
          for (const value of ["Admitted team catalog", "Admitted guide catalog", "Admitted skills: maestro-run", "# Your team", "# Governed work"])
            expect(text(expanded)).toContain(value)
          expect(text(expanded)).not.toContain("The skill tool is admitted but not offered")
          expect(text(expanded)).not.toContain("Open the exact name skill with discover_tools")
          // Compare to the original registry definition, then prove the same offered schema settles through the runner.
          const registry = yield* ToolRegistry.Service
          const canonical = yield* registry.materialize([], { advertisedNames: ["skill"] })
          expect(canonical.definitions).toHaveLength(1)
          expect(JSON.stringify(expanded.tools.find((definition) => definition.name === "skill")))
            .toBe(JSON.stringify(canonical.definitions[0]))
          expect(loaded).toEqual(["maestro-run"])
          const transcript = yield* sessions.context(sessionID)
          expect(transcript.flatMap((message) => message.type === "assistant" ?
            message.content.filter((part) => part.type === "tool" && part.id === "guide-load") : []))
            .toMatchObject([{ name: "skill", state: { status: "completed", input: { name: "maestro-run" } } }])
        }
      }))
  }
})
