import type { Agent } from "@/v2-wire"
import type { AgentsDetailOutput } from "@orchestra/client"

type AgentDetail = AgentsDetailOutput["data"]

/**
 * The seat's skill roots, each holding the nodes below it, then the catalog skills the seat does not already carry.
 * Only the roots and catalog skills are listed to the agent; a child opens through its parent.
 */
export function agentSkills(agent: Agent, detail: AgentDetail | undefined): AgentSkill[] {
  const tree = agent.skills ?? []
  const below = Map.groupBy(
    tree.filter((skill) => skill.parent !== undefined),
    (skill) => skill.parent ?? "",
  )
  const node = (skill: (typeof tree)[number]): AgentSkill => ({
    name: skill.name,
    description: skill.description,
    when: skill.when,
    location: undefined,
    source: "seat",
    children: (below.get(skill.name) ?? []).map(node),
  })
  const names = new Set(tree.map((skill) => skill.name))
  return [
    ...tree.filter((skill) => skill.parent === undefined).map(node),
    ...(detail?.skills ?? [])
      .filter((skill) => !names.has(skill.name))
      .map((skill) => ({
        name: skill.name,
        description: skill.description ?? undefined,
        when: undefined,
        location: skill.location,
        source: "catalog" as const,
        children: [],
      })),
  ]
}

export type AgentSkill = {
  name: string
  source: "seat" | "catalog"
  description: string | undefined
  when: string | undefined
  location: string | undefined
  children: AgentSkill[]
}

