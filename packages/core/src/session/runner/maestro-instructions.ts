import { Effect } from "effect"
import { AgentV2 } from "../../agent"
import { AgentPrompt } from "../../agent/prompt"
import { SkillGuidance } from "../../skill/guidance"
import type { SystemContext } from "../../system-context"
import { projectCatalogs } from "../../system-context/algebra"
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
}

// Only the bundled prompt is partitioned. Unknown sections default to permanent instructions.
// A configured prompt, repository file, tool response or user message is never parsed for headings.
const sections = AgentPrompt.maestro.trimEnd().split(/\n\n(?=# )/).map((text) => ({
  heading: text.split("\n", 1)[0],
  text,
}))

function available(tools: ReadonlySet<string>, system: SystemContext.Generation) {
  return projectCatalogs(system, {
    "maestro/team": () => tools.has("task") ? undefined : "",
    "maestro/guide": () => tools.has("skill") ? undefined : "",
    "core/skill-guidance": (text, value) => tools.has("skill") ? SkillGuidance.compact(text, value) : "",
  })
}

const layers = Effect.fnUntraced(function* (turn: Turn) {
  // Use exactly the definitions that survived permission, workflow, step and scope filtering.
  const tools = new Set(turn.terminal || turn.recovery ? [] : turn.tools.map((tool) => tool.name))
  const has = (name: string) => tools.has(name)
  const family = (prefix: string) => [...tools].some((name) => name.startsWith(prefix))
  const dispatch = has("task")
  const engineering = dispatch || has("bash") || has("edit") || has("write") || has("apply_patch")
  const governed = !!turn.workflow || family("maestro_")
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
    ["# Briefs", dispatch || governed],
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
  if (turn.workflow) state.push(turn.workflow)
  // The existing terminal / recovery message remains in its original role, exactly once.
  return [core.join("\n\n"), yield* available(tools, turn.system), active.join("\n\n"), ...state].filter(Boolean)
})

export const instructionsForTurn = Effect.fnUntraced(function* (turn: Turn) {
  const context = [turn.system.baseline, turn.workflow].filter((text): text is string => !!text)
  const prompt = turn.agent.info?.system
  const system = !turn.hosted && turn.agent.id === AgentV2.defaultID && prompt === AgentPrompt.maestro
    ? yield* layers(turn)
    : prompt ? [prompt, ...context] : context
  return { context, system }
})
