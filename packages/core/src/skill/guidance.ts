export * as SkillGuidance from "./guidance"

import { makeLocationNode } from "../effect/app-node"
import { ContextBudget } from "../session/context-budget"
import { Context, Effect, Layer, Schema } from "effect"
import { AgentV2 } from "../agent"
import { PermissionV2 } from "../permission"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import { SkillV2 } from "../skill"
import { SystemContext } from "../system-context/index"

const Summary = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
})
type Summary = typeof Summary.Type

// Bounds the advertised list so a large skill catalog cannot crowd the system prompt. Skills past the budget keep
// only their names; the skill tool still loads them by exact name.
const DESCRIPTION_LIMIT = 300
const LIST_BUDGET = 12_000

const render = (skills: ReadonlyArray<Summary>, compact = false) => {
  const entries = skills.map((skill) =>
    [
      "  <skill>",
      `    <name>${skill.name}</name>`,
      `    <description>${clip(skill.description)}</description>`,
      "  </skill>",
    ].join("\n"),
  )
  const shown = entries.reduce(
    (fit, entry) =>
      fit.full || fit.used + entry.length > LIST_BUDGET
        ? { ...fit, full: true }
        : { used: fit.used + entry.length, count: fit.count + 1, full: false },
    { used: 0, count: 0, full: false },
  ).count
  const rest = skills.slice(shown).map((skill) => skill.name)
  return [
    "Skills provide specialized instructions and workflows for specific tasks.",
    "Use the skill tool to load a skill when a task matches its description.",
    ...(skills.length === 0
      ? ["No skills are currently available."]
      : [
          "<available_skills>",
          ...entries.slice(0, shown).map((entry, index) =>
            compact ? `- ${skills[index].name} — ${clip(skills[index].description)}` : entry),
          "</available_skills>",
          ...(rest.length === 0
            ? []
            : [
                `${rest.length} more skills are available but not described here. Load one by its exact name with the skill tool when its name matches the task: ${rest.join(", ")}`,
              ]),
        ]),
  ].join("\n")
}

const clip = (text: string) =>
  text.length <= DESCRIPTION_LIMIT ? text : `${text.slice(0, DESCRIPTION_LIMIT - 1).trimEnd()}…`

const summaries = Schema.is(Schema.Array(Summary))

/** Only change the layout of the exact, admitted listing. Keep XML for ambiguous multi-line entries. */
export function compact(text: string, value: Schema.Json, index = false, budget?: ContextBudget.Plan, required: readonly string[] = []) {
  if (!summaries(value) || value.some((skill) => /[\r\n]/.test(skill.name + skill.description))) return
  if (render(value) !== text) return
  if (budget && value.length && budget.estimate(text) > budget.skills) {
    const header = "Partial skill index. An omitted name is not a denial. Open /instructions with discover_tools for the complete admitted listing, or load a matching skill with skill."
    const pinned = new Set(value.filter((entry) => required.includes(entry.name)).map((entry) => entry.name))
    const terms = budget.terms
    // Only rank admitted names and descriptions. No parsing of arbitrary sources,
    // no fetching bodies here and no permission derived from a relevance score.
    const ranked = value.map(({ name, description }) => {
      const score = ContextBudget.relevance(terms, name, description)
      const line = "- " + name + (index ? "" : " — " + clip(description))
      return { line, name, score }
    }).sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    // An admitted prerequisite is an instruction, not filler: keep its name even under a tiny advisory target.
    let result = [header, ...[...pinned].map((name) => "- " + name)].join("\n")
    for (const item of ranked) {
      if (pinned.has(item.name)) continue
      const full = result + "\n" + item.line
      const short = result + "\n- " + item.name
      if (budget.estimate(full) <= budget.skills) result = full
      else if (budget.estimate(short) <= budget.skills) result = short
    }
    return result
  }
  if (index && value.length) return [
    "Load matching skills by exact name with skill. Open /instructions with discover_tools for descriptions.",
    ...value.map((entry) => "- " + entry.name),
  ].join("\n")
  return render(value, true)
}

export interface Interface {
  /** The skill listing for the agent and, given a scoped Session, narrowed to that Session's scope. */
  readonly load: (agent: AgentV2.Selection, sessionID?: SessionSchema.ID) => Effect.Effect<SystemContext.SystemContext>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/SkillGuidance") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const skills = yield* SkillV2.Service
    const store = yield* SessionStore.Service

    return Service.of({
      load: Effect.fn("SkillGuidance.load")(function* (selection, sessionID) {
        const agent = selection.info
        if (!agent) return SystemContext.empty
        const all = yield* skills.list()
        const scope = sessionID ? (yield* store.scope(sessionID))?.scope : undefined
        const permitted = SkillV2.available(all, agent, scope).filter((skill) => !SkillV2.nested(all, skill))
        if (permitted.length === 0 && PermissionV2.evaluate("skill", "*", agent.permissions).effect === "deny")
          return SystemContext.empty
        const available = permitted
          .flatMap((skill) =>
            skill.description === undefined ? [] : [{ name: skill.name, description: skill.description }],
          )
          .toSorted((a, b) => a.name.localeCompare(b.name))
        return SystemContext.make({
          key: SystemContext.Key.make("core/skill-guidance"),
          catalog: true,
          codec: Schema.toCodecJson(Schema.Array(Summary)),
          load: Effect.succeed(available),
          baseline: render,
          update: (_previous, current) =>
            [
              "The available skills have changed. This list supersedes the previous available skills list.",
              render(current),
            ].join("\n"),
          removed: () => "Skill guidance is no longer available. Do not use any previously listed skill.",
        })
      }),
    })
  }),
)

export const locationLayer = layer

export const node = makeLocationNode({ service: Service, layer, deps: [SkillV2.node, SessionStore.node] })
