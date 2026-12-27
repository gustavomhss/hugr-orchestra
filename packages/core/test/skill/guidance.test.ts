import { ContextBudget } from "../../src/session/context-budget"
import path from "path"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AbsolutePath } from "@orchestra/core/schema"
import { SkillV2 } from "@orchestra/core/skill"
import { SystemContext } from "@orchestra/core/system-context"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { projectCatalogs } from "../../src/system-context/algebra"
import { it } from "../lib/effect"

const maestro = AgentV2.ID.make("maestro")
const effect = SkillV2.Info.make({
  name: "effect",
  description: "Build applications with Effect",
  location: AbsolutePath.make(path.resolve("/skills/effect/SKILL.md")),
  content: "Effect guidance",
})
const hidden = SkillV2.Info.make({
  name: "hidden",
  location: AbsolutePath.make(path.resolve("/skills/hidden/SKILL.md")),
  content: "Undescribed guidance",
})
const denied = SkillV2.Info.make({
  name: "denied",
  description: "Must not be advertised",
  location: AbsolutePath.make(path.resolve("/skills/denied/SKILL.md")),
  content: "Denied guidance",
})

const layer = (list: () => SkillV2.Info[]) =>
  AppNodeBuilder.build(SkillGuidance.node, [
    [SkillV2.node, Layer.mock(SkillV2.Service, { list: () => Effect.succeed(list()) })],
  ])

describe("SkillGuidance", () => {
  it.effect("renders described agent skills and reconciles the complete available list", () => {
    const agent = AgentV2.Info.make({
      ...AgentV2.Info.empty(maestro),
      permissions: [{ action: "skill", resource: "denied", effect: "deny" }],
    })
    let skills = [hidden, denied, effect]
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      const initialized = yield* guidance
        .load({ id: agent.id, info: agent })
        .pipe(Effect.flatMap(SystemContext.initialize))

      expect(initialized.baseline).toBe(
        [
          "Skills provide specialized instructions and workflows for specific tasks.",
          "Use the skill tool to load a skill when a task matches its description.",
          "<available_skills>",
          "  <skill>",
          "    <name>effect</name>",
          "    <description>Build applications with Effect</description>",
          "  </skill>",
          "</available_skills>",
        ].join("\n"),
      )

      const projected = yield* projectCatalogs(initialized, { "core/skill-guidance": SkillGuidance.compact })
      const index = yield* projectCatalogs(initialized, {
        "core/skill-guidance": (text, value) => SkillGuidance.compact(text, value, true),
      })
      expect(index).toContain("/instructions")
      expect(index).toContain("- effect")
      expect(index).not.toContain("Build applications with Effect")
      expect(index).not.toContain("denied")
      expect(index).not.toContain("hidden")
      expect(projected).toContain("- effect — Build applications with Effect")
      expect(projected).not.toContain("denied")
      expect(projected).not.toContain("<skill>")
      expect(initialized.baseline).toContain("<skill>")
      expect(SkillGuidance.compact(initialized.baseline, [{ name: "other", description: "other" }])).toBeUndefined()
      skills = []
      expect(
        yield* guidance
          .load({ id: agent.id, info: agent })
          .pipe(Effect.flatMap((context) => SystemContext.reconcile(context, initialized.snapshot))),
      ).toMatchObject({
        _tag: "Updated",
        text: expect.stringContaining("No skills are currently available."),
      })
    }).pipe(Effect.provide(layer(() => skills)))
  })

  it.effect("clips long descriptions and lists skills past the budget by name only", () => {
    const agent = AgentV2.Info.make(AgentV2.Info.empty(maestro))
    const many = Array.from({ length: 60 }, (_, index) =>
      SkillV2.Info.make({
        name: `skill-${String(index).padStart(2, "0")}`,
        description: "x".repeat(400),
        location: AbsolutePath.make(path.resolve(`/skills/skill-${index}/SKILL.md`)),
        content: "guidance",
      }),
    )
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      const generation = yield* guidance.load({ id: agent.id, info: agent }).pipe(Effect.flatMap(SystemContext.initialize))
      const { baseline } = generation
      const projected = yield* projectCatalogs(generation, { "core/skill-guidance": SkillGuidance.compact })
      expect(projected.split("</available_skills>")[1]).toEqual(baseline.split("</available_skills>")[1])
      expect(projected).toContain(`- skill-00 — ${"x".repeat(299)}…`)
      expect(projected).not.toContain("- skill-59 —")
      const listed = baseline.slice(baseline.indexOf("<available_skills>"), baseline.indexOf("</available_skills>"))

      const budget = { ...ContextBudget.plan([], 2), skills: 68, terms: new Set(["skill-59"]) }
      const focused = yield* projectCatalogs(generation, {
        "core/skill-guidance": (text, value) => SkillGuidance.compact(text, value, false, budget),
      })
      expect(focused).toContain("/instructions")
      expect(focused).toContain("- skill-59")
      expect(focused).not.toContain("- skill-58")
      expect(budget.estimate(focused)).toBeLessThanOrEqual(budget.skills)
      const mandatory = yield* projectCatalogs(generation, {
        "core/skill-guidance": (text, value) => SkillGuidance.compact(text, value, false, { ...budget, skills: 1 }, ["skill-00", "not-admitted"]),
      })
      expect(mandatory).toContain("Partial skill index")
      expect(mandatory).toContain("- skill-00")
      expect(mandatory).not.toContain("not-admitted")
      expect(listed.length).toBeLessThanOrEqual(12_100)
      expect(listed).toContain(`<description>${"x".repeat(299)}…</description>`)
      expect(listed).not.toContain("x".repeat(300))
      expect(listed).toContain("<name>skill-00</name>")
      expect(listed).not.toContain("<name>skill-59</name>")
      expect(baseline).toMatch(/\d+ more skills are available but not described here\..*skill-59$/)
    }).pipe(Effect.provide(layer(() => many)))
  })

  it.effect("omits guidance when the selected agent denies all skills", () => {
    const agent = AgentV2.Info.make({
      ...AgentV2.Info.empty(maestro),
      permissions: [{ action: "skill", resource: "*", effect: "deny" }],
    })
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      expect(
        yield* guidance.load({ id: agent.id, info: agent }).pipe(Effect.flatMap(SystemContext.initialize)),
      ).toEqual({
        baseline: "",
        snapshot: {},
      })
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("omits guidance when a resource-specific denial follows the global denial", () => {
    const agent = AgentV2.Info.make({
      ...AgentV2.Info.empty(maestro),
      permissions: [
        { action: "skill", resource: "*", effect: "deny" },
        { action: "skill", resource: "hidden", effect: "deny" },
      ],
    })
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      expect(
        yield* guidance.load({ id: agent.id, info: agent }).pipe(Effect.flatMap(SystemContext.initialize)),
      ).toEqual({
        baseline: "",
        snapshot: {},
      })
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("retains specifically allowed skills after a global denial", () => {
    const agent = AgentV2.Info.make({
      ...AgentV2.Info.empty(maestro),
      permissions: [
        { action: "skill", resource: "*", effect: "deny" },
        { action: "skill", resource: "effect", effect: "allow" },
      ],
    })
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      expect(
        (yield* guidance.load({ id: agent.id, info: agent }).pipe(Effect.flatMap(SystemContext.initialize))).baseline,
      ).toContain("<name>effect</name>")
    }).pipe(Effect.provide(layer(() => [effect])))
  })

  it.effect("omits guidance when a specifically allowed skill is denied again", () => {
    const agent = AgentV2.Info.make({
      ...AgentV2.Info.empty(maestro),
      permissions: [
        { action: "skill", resource: "*", effect: "deny" },
        { action: "skill", resource: "effect", effect: "allow" },
        { action: "skill", resource: "effect", effect: "deny" },
      ],
    })
    return Effect.gen(function* () {
      const guidance = yield* SkillGuidance.Service
      expect(
        yield* guidance.load({ id: agent.id, info: agent }).pipe(Effect.flatMap(SystemContext.initialize)),
      ).toEqual({
        baseline: "",
        snapshot: {},
      })
    }).pipe(Effect.provide(layer(() => [effect])))
  })
})
