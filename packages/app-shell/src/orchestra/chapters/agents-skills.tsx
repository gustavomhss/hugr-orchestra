import { For, Show } from "solid-js"
import type { Agent } from "@/v2-wire"
import type { AgentsDetailOutput } from "@orchestra/client"
import { useLanguage } from "@/context/language"

/**
 * The seat's skill roots, each holding the nodes below it, then the catalog skills the seat does not already carry.
 * Only the roots and catalog skills are listed to the agent; a child opens through its parent.
 */
export function agentSkills(agent: Agent, detail: AgentsDetailOutput["data"] | undefined): AgentSkill[] {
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
        children: [],
      })),
  ]
}

type AgentSkill = {
  name: string
  description: string | undefined
  when: string | undefined
  location: string | undefined
  children: AgentSkill[]
}

// A root or branch opens to the nodes below it, as the agent opens them one level at a time; a leaf says when it is opened.
export function SkillNode(props: { skill: AgentSkill; root?: boolean }) {
  const language = useLanguage()
  const row = () => (
    <>
      <code>{props.skill.name}</code>
      <span>
        {props.skill.description ?? ""}
        <Show when={props.skill.when}>
          {(when) => <small>{language.t("orchestra.agents.skills.when", { when: when() })}</small>}
        </Show>
      </span>
      <span class={props.root ? "agent-list-tag" : "agent-tab-count"}>
        {props.root
          ? language.t(props.skill.location ? "orchestra.agents.skills.catalog" : "orchestra.agents.skills.seat")
          : props.skill.children.length || ""}
      </span>
    </>
  )
  return (
    <li>
      <Show when={props.skill.children.length} fallback={row()}>
        <details>
          <summary>{row()}</summary>
          <ul class="agent-list">
            <For each={props.skill.children}>{(child) => <SkillNode skill={child} />}</For>
          </ul>
        </details>
      </Show>
    </li>
  )
}
