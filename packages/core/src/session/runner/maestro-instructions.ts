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

function available(tools: ReadonlySet<string>, system: SystemContext.Generation, brief: boolean) {
  return projectCatalogs(system, {
    "maestro/team": () => tools.has("task") ? undefined : "",
    "maestro/guide": () => {
      if (!tools.has("skill")) return ""
      if (brief) return "For Orchestra questions, open /instructions with discover_tools for the guide index, then load the matching guide leaf with skill before answering."
    },
    "core/skill-guidance": (text, value) => tools.has("skill") ? SkillGuidance.compact(text, value, brief) : "",
  })
}

const layers = Effect.fnUntraced(function* (turn: Turn) {
  // Use exactly the definitions that survived permission, workflow, step and scope filtering.
  const tools = new Set(turn.terminal || turn.recovery ? [] : turn.tools.map((tool) => tool.name))
  const has = (name: string) => tools.has(name)
  const family = (prefix: string) => [...tools].some((name) => name.startsWith(prefix))
  // Never shorten a fixed surface. Only the runner's live navigator can
  // restore deferred guidance without widening the seat's permissions.
  const brief = !!turn.phase && turn.phase !== "expanded" && has("discover_tools") && !turn.workflow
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
  if (turn.workflow) state.push(turn.workflow)
  // The existing terminal / recovery message remains in its original role, exactly once.
  return [core.join("\n\n"), yield* available(tools, turn.system, brief), active.join("\n\n"), ...state].filter(Boolean)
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
      if (turn.phase && turn.phase !== "expanded" && tools.has("discover_tools")) {
        const working = turn.phase === "working"
        const text = yield* projectCatalogs(turn.system, {
          "core/skill-guidance": (text, value) => tools.has("skill") ? SkillGuidance.compact(text, value, working) : "",
        })
        const body = working && turn.agent.id === "backend" ? seat.working ?? seat.original : seat.original
        return { context, system: [body, text].filter(Boolean) }
      }
    }
  }
  return { context, system: prompt ? [prompt, ...context] : context }
})
