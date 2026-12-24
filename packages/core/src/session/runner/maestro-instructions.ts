import type { ContextBudget } from "../context-budget"
import { Effect } from "effect"
import { AgentV2 } from "../../agent"
import { AgentPrompt } from "../../agent/prompt"
import { SkillGuidance } from "../../skill/guidance"
import type { SystemContext } from "../../system-context"
import { projectCatalogs } from "../../system-context/algebra"
import type { InstructionPhase } from "../../tool/discovery"
import type { SessionScope } from "../scope"
import type { SessionMessage } from "../message"
import { GOVERNED_PLAYBOOK } from "./execution-host"

type Turn = {
  readonly budget?: ContextBudget.Plan
  // Available only from the runner's current, authentic navigator. This is guidance input, never a tool grant.
  readonly instructionNames?: readonly string[]
  readonly agent: AgentV2.Selection
  readonly system: SystemContext.Generation
  readonly tools: readonly { readonly name: string }[]
  readonly history: readonly SessionMessage.Message[]
  readonly workflow?: string
  readonly terminal: boolean
  readonly recovery: boolean
  readonly hosted: boolean
  readonly phase?: InstructionPhase
  readonly prStage?: SessionScope.State["prStage"]
}

// Only the bundled prompt is partitioned. Unknown sections default to permanent instructions.
// A configured prompt, repository file, tool response or user message is never parsed for headings.
const sections = AgentPrompt.maestro.trimEnd().split(/\n\n(?=# )/).map((text) => ({
  heading: text.split("\n", 1)[0],
  text,
}))

export function supportsDiscovery(agent: AgentV2.Selection) {
  const prompt = agent.info?.system
  if (agent.id === AgentV2.defaultID) return prompt === AgentPrompt.maestro
  return !!agent.info?.native && !!prompt && agent.instructions?.original === prompt
}

// A tool with the same name is not a navigator: the runner issues a phase only for its live, authorized cursor.
function liveNavigator(turn: Turn) {
  return !!turn.phase && !turn.workflow && !turn.prStage &&
    !turn.hosted && !turn.terminal && !turn.recovery && turn.tools.some((tool) => tool.name === "discover_tools")
}

function navigable(turn: Turn) {
  return liveNavigator(turn) && turn.phase !== "expanded"
}

// If skill is deferred, absence from the short schema list does not mean it was denied.
const deferredSkill = "The skill tool is admitted but not offered on this turn. Open the exact name skill with discover_tools to load its original schema. Open /instructions for the complete admitted skill list before concluding a required playbook is unavailable. A partial list is not a refusal. Honor any actual denial or HOLD."

function instructionNames(turn: Turn) {
  return liveNavigator(turn) && turn.instructionNames ? new Set(turn.instructionNames) : undefined
}

function available(tools: ReadonlySet<string>, system: SystemContext.Generation, brief: boolean, skillAdmitted: boolean, budget?: ContextBudget.Plan) {
  return projectCatalogs(system, {
    "maestro/team": () => tools.has("task") ? undefined : "",
    "maestro/guide": () => {
      if (!skillAdmitted) return ""
      if (brief) return "For Orchestra questions, open /instructions with discover_tools for the guide index, then load the matching guide leaf with skill before answering."
    },
    "core/skill-guidance": (text, value) => {
      if (!skillAdmitted) return ""
      // Non-brief guidance retains every admitted name/description in the pre-budget compact representation.
      return brief ? SkillGuidance.compact(text, value, true, budget, ["maestro-run"])
        : SkillGuidance.compact(text, value, false)
    },
  })
}

const layers = Effect.fnUntraced(function* (turn: Turn) {
  // Normally use the offered definitions. An explicit /instructions request restores guidance for the same
  // admitted catalog, even when focused schemas leave skill or task out of the wire request.
  const admitted = instructionNames(turn)
  const offered = new Set(turn.terminal || turn.recovery ? [] : turn.tools.map((tool) => tool.name))
  const tools = turn.phase === "expanded" && admitted ? admitted : offered
  const has = (name: string) => tools.has(name)
  const family = (prefix: string) => [...tools].some((name) => name.startsWith(prefix))
  // Never shorten a fixed surface. Only the runner's live navigator can
  // restore deferred guidance without widening the seat's permissions.
  const brief = navigable(turn)
  const skillAdmitted = has("skill") || (brief && admitted?.has("skill") === true)
  const dispatch = has("task")
  const engineering = (!brief && dispatch) || has("bash") || has("edit") || has("write") || has("apply_patch")
  const governed = !!turn.workflow || family("maestro_")
  const planning = !brief || family("maestro_record_plan") || has("maestro_workflows") || family("maestro_arsenal_")
  const continuing = turn.history.some((message) => message.type === "assistant")
  const compacted = turn.history.some((message) => message.type === "compaction")
  const governedProcedureLoaded = has("maestro_record_plan_revision") && turn.history.some((message) =>
    message.type === "assistant" && message.content.some((part) =>
      part.type === "tool" && part.name === "skill" && part.state.status === "completed" &&
      !part.provider?.executed && !part.time.pruned && part.state.input.name === GOVERNED_PLAYBOOK))
  const procedures = new Map([
    ["# Tools", tools.size > 0],
    ["# Shell", has("bash")],
    ["# Project board", family("board_")],
    ["# Arsenal", family("maestro_arsenal_")],
    ["# Your team", dispatch],
    ["# Live meetings", has("team_message")],
    ["# The MCP Dock", family("dock_")],
    ["# Doing the work", engineering],
    ["# Briefs", planning && (dispatch || governed)],
    ["# Governed work", governed],
    ["# Durable plan records", governedProcedureLoaded || !!turn.workflow],
    ["# Playbooks", has("skill")],
  ])
  const core: string[] = []
  const active: string[] = []
  const state: string[] = []
  for (const { heading, text } of sections) {
    if (heading === "# Long sessions") {
      if (compacted || (continuing && (has("context_compact") || has("context_recall")))) state.push(text)
    } else if (!procedures.has(heading)) core.push(text)
    else if (procedures.get(heading)) active.push(text)
  }
  if (brief && !planning && (dispatch || governed)) {
    active.push("Before planning or assigning an epic, open /instructions with discover_tools for the full brief and work procedures. Keep upstream authorship, packet boundaries and existing approval gates. A WP step is not a Task. Preserve unrelated work, never revert or stash it, and require passing checks or report missing proof.")
  }
  if (skillAdmitted && !offered.has("skill")) active.push(deferredSkill)
  if (turn.phase === "expanded" && admitted && [...admitted].some((name) => !offered.has(name)))
    active.push("Guidance may describe admitted tools that are not offered on this turn. Open their exact names with discover_tools to get their original schemas. Guidance is not a grant and never overrides a refusal.")
  if (turn.workflow) state.push(turn.workflow)
  // The existing terminal / recovery message remains in its original role, exactly once.
  return [core.join("\n\n"), yield* available(tools, turn.system, brief, skillAdmitted, turn.budget), active.join("\n\n"), ...state].filter(Boolean)
})

export const instructionsForTurn = Effect.fnUntraced(function* (turn: Turn) {
  const context = [turn.system.baseline, turn.workflow].filter((text): text is string => !!text)
  const prompt = turn.agent.info?.system
  if (!turn.hosted && supportsDiscovery(turn.agent)) {
    if (turn.agent.id === AgentV2.defaultID) return { context, system: yield* layers(turn) }
    const seat = turn.agent.instructions
    if (seat && !turn.workflow && !turn.recovery && !turn.terminal) {
      // Quick PR intake is a host-authored stage. Its entry card has its
      // own contract. Never substitute that contract for a finish turn.
      if (turn.agent.id === "lucy" && turn.prStage === "entry" && seat.working)
        return { context, system: [seat.working, ...context] }
      const tools = new Set(turn.tools.map((tool) => tool.name))
      const admitted = instructionNames(turn)
      const brief = navigable(turn)
      if (brief || (turn.phase === "expanded" && admitted)) {
        const skillAdmitted = tools.has("skill") || admitted?.has("skill") === true
        const working = turn.phase === "working"
        const text = yield* projectCatalogs(turn.system, {
          "core/skill-guidance": (text, value) => {
            if (!skillAdmitted) return ""
            return brief ? SkillGuidance.compact(text, value, working, turn.budget)
              : SkillGuidance.compact(text, value, false)
          },
        })
        const body = working && turn.agent.id === "backend" ? seat.working ?? seat.original : seat.original
        return { context, system: [body, text, skillAdmitted && !tools.has("skill") ? deferredSkill : ""].filter(Boolean) }
      }
    }
  }
  return { context, system: prompt ? [prompt, ...context] : context }
})
