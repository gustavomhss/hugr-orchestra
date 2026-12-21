import { createMemo, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import { useLanguage } from "@/context/language"
import type { AgentDetail } from "./agents-capabilities"
import { AgentIcon } from "./agents-icon"
import { agentSkills, type AgentSkill } from "./agents-skill-model"
import "./agents-skill-tree.css"

export function AgentSkillsPanel(props: {
  agent: Agent
  detail?: AgentDetail
  detailFailed?: boolean
  onRetry?: () => void
}) {
  const language = useLanguage()
  const id = createUniqueId()
  const [state, setState] = createStore({
    search: "",
    expanded: [] as string[],
    openedMatches: [] as string[],
    closedMatches: [] as string[],
  })
  const skills = createMemo(() => agentSkills(props.agent, props.detail))
  const query = createMemo(() => state.search.trim().toLocaleLowerCase())
  const search = createMemo(() => matchingSkills(skills(), query()))
  const visible = createMemo(() => skills().filter((skill) => !query() || search().branches.has(skill.name)))
  let input: HTMLInputElement | undefined

  const clearSearch = () => {
    setState({ search: "", openedMatches: [], closedMatches: [] })
    input?.focus()
  }
  const expand = (name: string, open: boolean) => {
    if (query()) {
      setState("openedMatches", (current) => {
        if (open) return current.includes(name) ? current : [...current, name]
        return current.filter((entry) => entry !== name)
      })
      setState("closedMatches", (current) => {
        if (open) return current.filter((entry) => entry !== name)
        return current.includes(name) ? current : [...current, name]
      })
      return
    }
    setState("expanded", (current) => {
      if (open) return current.includes(name) ? current : [...current, name]
      return current.filter((entry) => entry !== name)
    })
  }

  return (
    <section class="agent-group agent-skill-browser" aria-labelledby={id}>
      <header class="agent-skill-browser-head">
        <h2 class="mx-section" id={id}>{language.t("orchestra.agents.skills.title")}</h2>
        <p class="mx-note">{language.t("orchestra.agents.skills.note")}</p>
      </header>

      <Show when={skills().length}>
        <div class="agent-skill-toolbar">
          <label class="agents-search agent-skill-search">
            <AgentIcon name="search" />
            <input
              ref={(element) => { input = element }}
              type="search"
              dir="auto"
              value={state.search}
              aria-label={language.t("orchestra.agents.skillsBrowser.search")}
              placeholder={language.t("orchestra.agents.skillsBrowser.search")}
              onInput={(event) => setState({ search: event.currentTarget.value, openedMatches: [], closedMatches: [] })}
            />
          </label>
          <Show
            when={state.search}
            fallback={
              <button
                type="button"
                class="mx-btn agent-skill-toolbar-action"
                disabled={!state.expanded.length}
                onClick={() => setState("expanded", [])}
              >
                {language.t("orchestra.agents.skillsBrowser.collapseAll")}
              </button>
            }
          >
            <button type="button" class="mx-btn agent-skill-toolbar-action" onClick={clearSearch}>
              {language.t("orchestra.agents.skillsBrowser.clearSearch")}
            </button>
          </Show>
        </div>
      </Show>

      <Show when={props.detailFailed}>
        <div class="mx-empty agent-skill-notice" role="alert">
          <p>{language.t(skills().length ? "orchestra.agents.skills.partial" : "orchestra.agents.detail.error")}</p>
          <Show when={props.onRetry}>
            <button type="button" class="mx-btn" onClick={props.onRetry}>
              {language.t("orchestra.agents.retry")}
            </button>
          </Show>
        </div>
      </Show>
      <Show when={!props.detail && !props.detailFailed}>
        <p class="mx-note" role="status">{language.t("orchestra.agents.detail.loading")}</p>
      </Show>
      <Show when={query() && skills().length}>
        <p class="agent-skill-results" role="status" aria-live="polite">
          {language.t("orchestra.agents.skillsBrowser.matches", { count: search().matches.size })}
        </p>
      </Show>
      <Show when={skills().length && !visible().length}>
        <div class="mx-empty agent-skill-notice" role="status">
          <p>{language.t("orchestra.agents.noCapabilities")}</p>
        </div>
      </Show>

      <For each={["seat", "catalog"] as const}>
        {(source) => {
          const entries = createMemo(() => skills().filter((skill) => skill.source === source))
          const count = createMemo(() => entries().filter((skill) => !query() || search().branches.has(skill.name)).length)
          return (
            <section class="agent-skill-group" data-skill-group={source} hidden={!count()}>
              <header class="agent-skill-group-head">
                <h3>
                  {language.t(source === "seat"
                    ? "orchestra.agents.skillsBrowser.packaged"
                    : "orchestra.agents.skillsBrowser.catalog")}
                </h3>
                <span
                  class="agent-skill-count"
                  aria-label={language.t("orchestra.agents.skillsBrowser.entries", { count: count() })}
                >
                  {count()}
                </span>
              </header>
              <ul class="agent-skill-list">
                <For each={entries()}>
                  {(skill) => (
                    <SkillNode
                      skill={skill}
                      query={query()}
                      search={search()}
                      expanded={state.expanded}
                      openedMatches={state.openedMatches}
                      closedMatches={state.closedMatches}
                      onExpand={expand}
                      topLevel
                    />
                  )}
                </For>
              </ul>
            </section>
          )
        }}
      </For>

      <Show when={props.detail && !props.detailFailed && !skills().length}>
        <p class="mx-empty agent-skill-notice" role="status">{language.t("orchestra.agents.skills.empty")}</p>
      </Show>
    </section>
  )
}

function SkillNode(props: {
  skill: AgentSkill
  query: string
  search: ReturnType<typeof matchingSkills>
  expanded: readonly string[]
  openedMatches: readonly string[]
  closedMatches: readonly string[]
  onExpand: (name: string, open: boolean) => void
  topLevel?: boolean
  ancestorMatches?: boolean
}) {
  const language = useLanguage()
  const matched = createMemo(() => !!props.query && props.search.matches.has(props.skill.name))
  const visible = createMemo(() => !props.query || props.ancestorMatches || props.search.branches.has(props.skill.name))
  const open = createMemo(() => props.query
    ? (props.search.branches.has(props.skill.name) || props.openedMatches.includes(props.skill.name)) &&
      !props.closedMatches.includes(props.skill.name)
    : props.expanded.includes(props.skill.name))

  return (
    <li
      class="agent-skill-entry"
      data-skill-name={props.skill.name}
      data-skill-source={props.skill.source}
      data-top-level={props.topLevel || undefined}
      data-search-match={matched() || undefined}
      hidden={!visible()}
    >
      <details
        class="agent-skill-node"
        open={open()}
        onToggle={(event) => {
          // The parent keeps search-time choices separate from the person's normal expansion choices.
          if (!event.currentTarget.isConnected) return
          props.onExpand(props.skill.name, event.currentTarget.open)
        }}
      >
        <summary class="agent-skill-summary">
          <span class="agent-skill-symbol">
            <AgentIcon name={props.skill.children.length ? "skills" : "prompt"} />
          </span>
          <span class="agent-skill-label">
            <strong><bdi>{props.skill.name}</bdi></strong>
            <Show when={props.skill.description}>
              {(description) => <span class="agent-skill-preview" dir="auto">{description()}</span>}
            </Show>
          </span>
          <Show when={props.skill.children.length}>
            <span
              class="agent-skill-count"
              aria-label={language.t("orchestra.agents.skillsBrowser.children", { count: props.skill.children.length })}
            >
              {props.skill.children.length}
            </span>
          </Show>
          <span class="agent-skill-chevron"><AgentIcon name="chevron" /></span>
        </summary>
        <div class="agent-skill-content">
          <p class="agent-skill-description" dir="auto">
            {props.skill.description || language.t("orchestra.agents.skillsBrowser.noDescription")}
          </p>
          <Show when={props.skill.when}>
            {(when) => <p class="agent-skill-condition" dir="auto">{language.t("orchestra.agents.skills.when", { when: when() })}</p>}
          </Show>
          <Show when={props.skill.location}>
            {(location) => (
              <dl class="agent-skill-location">
                <dt>{language.t("orchestra.agents.skillsBrowser.source")}</dt>
                <dd><code dir="ltr" title={location()}>{location()}</code></dd>
              </dl>
            )}
          </Show>
          <Show when={open() && props.skill.children.length}>
            <ul class="agent-skill-children">
              <For each={props.skill.children}>
                {(skill) => (
                  <SkillNode
                    skill={skill}
                    query={props.query}
                    search={props.search}
                    expanded={props.expanded}
                    openedMatches={props.openedMatches}
                    closedMatches={props.closedMatches}
                    onExpand={props.onExpand}
                    ancestorMatches={props.ancestorMatches || matched()}
                  />
                )}
              </For>
            </ul>
          </Show>
        </div>
      </details>
    </li>
  )
}

/** Matching nodes retain their ancestor path. A matching branch also exposes its children without opening unrelated branches. */
function matchingSkills(skills: AgentSkill[], query: string) {
  const matches = new Set<string>()
  const branches = new Set<string>()
  const visit = (skill: AgentSkill): boolean => {
    const own = !!query && [skill.name, skill.description, skill.when]
      .some((value) => value?.toLocaleLowerCase().includes(query))
    if (own) matches.add(skill.name)
    const children = skill.children.map(visit).some(Boolean)
    if (own || children) branches.add(skill.name)
    return own || children
  }
  if (query) skills.forEach(visit)
  return { matches, branches }
}
