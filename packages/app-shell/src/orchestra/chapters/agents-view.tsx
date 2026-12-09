import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import type { AgentFileInfo } from "@/v2-types"
import { useLanguage } from "@/context/language"
import { agentKey } from "@/context/agent-identity"
import {
  agentAvatar,
  agentRole,
  agentRoster,
  isMaestro,
  inheritedAction,
  mcpPermission,
  permissionChoice,
  PERMISSION_TOOLS,
  type PermissionChoice,
} from "./agents-roster"
import { avatarUrl } from "../avatars"
import { AgentIcon } from "./agents-icon"

const PAGE_SIZE = 24

export function AgentsRoster(props: {
  agents: readonly Agent[]
  selected?: string
  /** The default profile is previewed only while the wide workspace can show it beside the roster. */
  preview?: string
  availability: (agent: Agent) => { ok: boolean; title?: string; modelIssue?: boolean } | undefined
  modelName?: (agent: Agent) => string | undefined
  working?: (agent: Agent) => boolean
  onOpen: (agent: Agent) => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({ search: "", page: 0, filter: "all" as "all" | "working" | "attention" })
  const all = createMemo(() => agentRoster(props.agents).sort((a, b) => Number(b.chat) - Number(a.chat)))
  const ready = (filter: typeof state.filter) =>
    filter === "working"
      ? props.working !== undefined
      : filter !== "attention" || all().every(({ agent }) => props.availability(agent) !== undefined)
  const roster = createMemo(() => {
    const search = state.search.trim().toLocaleLowerCase()
    return all().filter(({ agent }) => {
      if (state.filter === "working" && !props.working?.(agent)) return false
      if (state.filter === "attention" && props.availability(agent)?.ok !== false) return false
      return (
        !search ||
        [agentKey(agent), agent.name, agent.description ?? "", props.modelName?.(agent) ?? ""].some((value) =>
          value.toLocaleLowerCase().includes(search),
        )
      )
    })
  })
  const pages = () => Math.max(1, Math.ceil(roster().length / PAGE_SIZE))
  const page = () => Math.min(state.page, pages() - 1)
  const visible = createMemo(() => roster().slice(page() * PAGE_SIZE, (page() + 1) * PAGE_SIZE))
  let searchInput: HTMLInputElement | undefined
  return (
    <nav class="agents-roster" aria-label={language.t("orchestra.agents.directory")}>
      <div class="agents-roster-controls">
        <label class="agents-search">
          <AgentIcon name="search" />
          <input
            ref={(element) => { searchInput = element }}
            type="search"
            aria-label={language.t("orchestra.agents.search")}
            placeholder={language.t("orchestra.agents.search")}
            value={state.search}
            dir="auto"
            onInput={(event) => setState({ search: event.currentTarget.value, page: 0 })}
          />
        </label>
        <div class="agents-filters" role="group" aria-label={language.t("orchestra.agents.filters")}>
          <For each={["all", "working", "attention"] as const}>
            {(filter) => (
              <button
                type="button"
                aria-pressed={state.filter === filter}
                disabled={!ready(filter)}
                onClick={() => setState({ filter, page: 0 })}
              >
                {language.t(`orchestra.agents.filter.${filter}`)}
              </button>
            )}
          </For>
        </div>
        <Show when={state.search || state.filter !== "all"}>
          <button
            type="button"
            class="mx-link agents-clear"
            onClick={() => {
              setState({ search: "", filter: "all", page: 0 })
              searchInput?.focus()
            }}
          >
            {language.t("orchestra.agents.clearFilters")}
          </button>
        </Show>
        <p class="agents-range" role="status" aria-live="polite">
          {language.t("orchestra.agents.page.range", {
            start: roster().length ? page() * PAGE_SIZE + 1 : 0,
            end: Math.min((page() + 1) * PAGE_SIZE, roster().length),
            total: roster().length,
          })}
        </p>
      </div>
      <Show
        when={roster().length}
        fallback={
          <div class="agents-empty">
            <AgentIcon name="search" />
            <h3>{language.t("orchestra.agents.noMatches")}</h3>
            <p>{language.t("orchestra.agents.noMatchesHint")}</p>
          </div>
        }
      >
        <ul class="agents-grid" aria-label={language.t("orchestra.agents.roster")}>
          <For each={visible()}>
            {(item, index) => {
              const id = `agent-${agentKey(item.agent)}`
              const issue = () => props.availability(item.agent)
              return (
                <li
                  class="agent"
                  aria-labelledby={id}
                  aria-setsize={roster().length}
                  aria-posinset={page() * PAGE_SIZE + index() + 1}
                >
                  <a
                    class="agent-row"
                    href={`/orchestra/agents/${encodeURIComponent(agentKey(item.agent))}`}
                    aria-current={props.selected === agentKey(item.agent) ? "page" : undefined}
                    data-preview={props.preview === agentKey(item.agent) || undefined}
                    onClick={(event) => {
                      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                      event.preventDefault()
                      props.onOpen(item.agent)
                    }}
                  >
                    <AgentPortrait agent={item.agent} class="agent-avatar" working={props.working?.(item.agent)} />
                    <span class="agent-row-body">
                      <span class="agent-row-title">
                        <bdi id={id} title={isMaestro(item.agent) ? language.t("orchestra.nav.maestro") : item.agent.name}>
                          {isMaestro(item.agent) ? language.t("orchestra.nav.maestro") : item.agent.name}
                        </bdi>
                        <AgentIcon name="chevron" />
                      </span>
                      <span class="agent-role">{language.t(`orchestra.agents.kind.${agentRole(item.agent)}`)}</span>
                      <span class="agent-desc" dir="auto">
                        {item.agent.description ?? language.t("orchestra.agents.noDescription")}
                      </span>
                      <Show when={props.working?.(item.agent) || issue()?.ok === false}>
                        <span
                          class="agent-row-state"
                          data-issue={issue()?.ok === false || undefined}
                          title={issue()?.title}
                        >
                          {language.t(
                            issue()?.ok === false
                              ? "orchestra.agents.filter.attention"
                              : "orchestra.agents.filter.working",
                          )}
                        </span>
                      </Show>
                    </span>
                  </a>
                </li>
              )
            }}
          </For>
        </ul>
      </Show>
      <Show when={pages() > 1}>
        <nav class="agents-pages" aria-label={language.t("orchestra.agents.pages")}>
          <button class="mx-btn" type="button" disabled={page() === 0} onClick={() => setState("page", page() - 1)}>
            <AgentIcon name="back" />
            {language.t("orchestra.agents.page.previous")}
          </button>
          <button
            class="mx-btn"
            type="button"
            disabled={page() + 1 === pages()}
            onClick={() => setState("page", page() + 1)}
          >
            {language.t("orchestra.agents.page.next")}
            <AgentIcon name="arrow" />
          </button>
        </nav>
      </Show>
    </nav>
  )
}

/** The agent's picture, or the star mark in the same slot when it has none. */
export function AgentPortrait(props: { agent: Agent; avatar?: string; class: string; working?: boolean }) {
  return (
    <Show
      when={avatarUrl(
        props.avatar === undefined ? agentAvatar(props.agent) : props.avatar || `lib:seat-${agentKey(props.agent)}`,
      )}
      fallback={
        <span class={`mx-mark ${props.class}`}>
          <svg class="agents-ic" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m8 1 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" />
          </svg>
        </span>
      }
    >
      {(url) => <img class={props.class} src={url()} alt="" data-working={props.working || undefined} />}
    </Show>
  )
}

/** One permission select per built-in tool, then one per configured MCP server covering all its tools. */
export function AgentToolPermissions(props: {
  rules: Agent["permission"]
  file: AgentFileInfo["permission"]
  filePath?: string
  draft: Record<string, PermissionChoice>
  servers: readonly string[]
  onChange: (tool: string, choice: PermissionChoice) => void
}) {
  const language = useLanguage()
  const rows = () => [
    ...PERMISSION_TOOLS.map((tool) => ({ tool, label: language.t(`orchestra.agents.tool.${tool}`) })),
    ...props.servers.map((server) => ({
      tool: mcpPermission(server),
      label: language.t("orchestra.agents.tool.mcp", { server }),
    })),
  ]
  // The MCP catalog may arrive after the file. Read its untouched value without inventing an Inherit draft.
  const choice = (tool: string) => props.draft[tool] ?? permissionChoice(props.file, tool, props.filePath)
  const customLabel = (tool: string) => {
    const value = props.file?.[tool]
    return typeof value === "string"
      ? language.t("orchestra.agents.choice.overridden", { action: language.t(`orchestra.agents.action.${value}`) })
      : language.t("orchestra.agents.choice.custom")
  }
  const inheritLabel = (tool: string) => {
    const action = inheritedAction(props.rules, tool, props.file?.[tool], props.filePath)
    if (!action) return language.t("orchestra.agents.choice.inherit")
    return language.t("orchestra.agents.choice.inheritValue", { action })
  }
  return (
    <div class="mx-table">
      <For each={rows()}>
        {(row) => (
          <div class="mx-row">
            <div class="mx-grow">
              <strong id={`agents-tool-${row.tool}`}>
                <bdi>{row.label}</bdi>
              </strong>
            </div>
            <select
              name={`perm-${row.tool}`}
              class="mx-search"
              aria-labelledby={`agents-tool-${row.tool}`}
              onChange={(event) => props.onChange(row.tool, event.currentTarget.value as PermissionChoice)}
            >
              <option value="inherit" selected={choice(row.tool) === "inherit"}>
                {inheritLabel(row.tool)}
              </option>
              <Show when={permissionChoice(props.file, row.tool, props.filePath) === "custom"}>
                <option value="custom" selected={choice(row.tool) === "custom"}>
                  {customLabel(row.tool)}
                </option>
              </Show>
              <For each={["allow", "ask", "deny"] as const}>
                {(action) => (
                  <option value={action} selected={choice(row.tool) === action}>
                    {language.t(`orchestra.agents.action.${action}`)}
                  </option>
                )}
              </For>
            </select>
          </div>
        )}
      </For>
    </div>
  )
}

/** The server's policy in evaluation order; resource patterns remain visible instead of inventing one effective action. */
export function AgentResolvedPermissions(props: { agent: Agent }) {
  const language = useLanguage()
  return (
    <div class="agent-resolved-permissions">
      <p class="mx-note">
        {language.t(props.agent.native ? "orchestra.agents.permissionsManaged" : "orchestra.agents.permissionsUnknown")}
      </p>
      <p class="mx-note">{language.t("orchestra.agents.permissionsOrder")}</p>
      <ul class="agent-list" aria-label={language.t("orchestra.agents.resolvedPermissions")}>
        <For each={props.agent.permission}>
          {(rule) => (
            <li class="agent-list-row">
              <div class="agent-list-copy">
                <strong>
                  <bdi>{rule.permission}</bdi>
                </strong>
                <code dir="auto">{rule.pattern}</code>
              </div>
              <span class="agent-source">{language.t(`orchestra.agents.action.${rule.action}`)}</span>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}
