import { describe, expect } from "bun:test"
import { Effect, Schema } from "effect"
import { LLMEvent } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { instructionsForTurn } from "../src/session/runner/maestro-instructions"
import { SystemContext } from "@orchestra/core/system-context"
import { it } from "./lib/effect"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { fragmentFixture, sessionID } from "./session-runner-harness"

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
