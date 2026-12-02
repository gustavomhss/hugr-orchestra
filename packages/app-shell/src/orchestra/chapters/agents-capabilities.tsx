import { createMemo, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import type { AgentsDetailOutput } from "@orchestra/client"
import { useLanguage } from "@/context/language"
import type { AtlasSnapshot } from "./atlas/atlas-types"
import { AgentIcon } from "./agents-icon"
import { AgentToolPermissions } from "./agents-view"
import type { AgentFileInfo } from "@/v2-types"
import type { PermissionChoice } from "./agents-roster"

export type AgentDetail = AgentsDetailOutput["data"]
export type AgentMemory = AtlasSnapshot["memory"][string]
/** The agent's Atlas records: undefined while the snapshot loads, a reason when there is no store to read. */
export type AgentMemoryState = { records: AgentMemory } | { missing: "empty" | "unsupported" | "error" } | undefined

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

export type AgentSkill = {
  name: string
  description: string | undefined
  when: string | undefined
  location: string | undefined
  children: AgentSkill[]
}

export function AgentToolsPanel(props: {
  disabled?: boolean
  detail?: AgentDetail
  detailFailed?: boolean
  onRetry?: () => void
  rules: Agent["permission"]
  file: AgentFileInfo["permission"]
  draft: Record<string, PermissionChoice>
  servers: readonly string[]
  onChange: (tool: string, choice: PermissionChoice) => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({ search: "" })
  const tools = createMemo(
    () =>
      props.detail?.tools.filter(
        (tool) =>
          !state.search.trim() ||
          [tool.name, tool.description].some((value) =>
            value.toLocaleLowerCase().includes(state.search.trim().toLocaleLowerCase()),
          ),
      ) ?? [],
  )
  return (
    <>
      <section class="agent-group">
        <div>
          <h2 class="mx-section">{language.t("orchestra.agents.tools.title")}</h2>
          <p class="mx-note">{language.t("orchestra.agents.tools.note")}</p>
        </div>
        <Switch>
          <Match when={props.detail}>
            {(detail) => (
              <Show
                when={detail().tools.length}
                fallback={<p class="mx-empty">{language.t("orchestra.agents.tools.empty")}</p>}
              >
                <>
                  <label class="agents-search agents-capability-search">
                    <AgentIcon name="search" />
                    <input
                      type="search"
                      value={state.search}
                      aria-label={language.t("orchestra.agents.searchTools")}
                      placeholder={language.t("orchestra.agents.searchTools")}
                      onInput={(event) => setState("search", event.currentTarget.value)}
                    />
                  </label>
                  <Show
                    when={tools().length}
                    fallback={
                      <p class="agents-filter-empty" role="status">
                        {language.t("orchestra.agents.noCapabilities")}
                      </p>
                    }
                  >
                    <ul class="agent-list">
                      <For each={tools()}>
                        {(tool) => (
                          <li>
                            <code>{tool.name}</code>
                            <span title={tool.description}>{tool.description.split("\n")[0]}</span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </>
              </Show>
            )}
          </Match>
          <Match when={props.detailFailed}>
            <div class="mx-empty" role="alert">
              <p>{language.t("orchestra.agents.detail.error")}</p>
              <Show when={props.onRetry}>
                <button type="button" class="mx-btn" onClick={props.onRetry}>
                  {language.t("orchestra.agents.retry")}
                </button>
              </Show>
            </div>
          </Match>
          <Match when={true}>
            <p class="mx-note">{language.t("orchestra.agents.detail.loading")}</p>
          </Match>
        </Switch>
      </section>
      <section class="agent-group">
        <h2 class="mx-section">{language.t("orchestra.agents.toolPermissions")}</h2>
        <p class="mx-note">{language.t("orchestra.agents.toolPermissionsNote")}</p>
        <fieldset class="agents-fieldset" disabled={props.disabled}>
          <AgentToolPermissions
            rules={props.rules}
            file={props.file}
            draft={props.draft}
            servers={props.servers}
            onChange={props.onChange}
          />
        </fieldset>
      </section>
    </>
  )
}

export function AgentToolkit(props: { detail?: AgentDetail; detailFailed?: boolean; onRetry?: () => void }) {
  const language = useLanguage()
  const [state, setState] = createStore({ search: "" })
  const engines = createMemo(
    () =>
      props.detail?.engines.filter(
        (engine) =>
          !state.search.trim() ||
          [engine.id, engine.input, engine.role, engine.version].some((value) =>
            value.toLocaleLowerCase().includes(state.search.trim().toLocaleLowerCase()),
          ),
      ) ?? [],
  )
  return (
    <section class="agent-group">
      <div>
        <h2 class="mx-section">{language.t("orchestra.agents.toolkit.engines")}</h2>
        <p class="mx-note">{language.t("orchestra.agents.toolkit.enginesNote")}</p>
      </div>
      <Switch>
        <Match when={props.detail}>
          {(detail) => (
            <Show
              when={detail().engines.length}
              fallback={<p class="mx-empty">{language.t("orchestra.agents.toolkit.noEngines")}</p>}
            >
              <>
                <label class="agents-search agents-capability-search">
                  <AgentIcon name="search" />
                  <input
                    type="search"
                    value={state.search}
                    aria-label={language.t("orchestra.agents.searchToolkit")}
                    placeholder={language.t("orchestra.agents.searchToolkit")}
                    onInput={(event) => setState("search", event.currentTarget.value)}
                  />
                </label>
                <Show
                  when={engines().length}
                  fallback={
                    <p class="agents-filter-empty" role="status">
                      {language.t("orchestra.agents.noCapabilities")}
                    </p>
                  }
                >
                  <ul class="agent-list agent-engines">
                    <For each={engines()}>
                      {(engine) => (
                        <li>
                          <code title={engine.upstream}>{engine.id}</code>
                          <span>{engine.input}</span>
                          <span class="agent-list-tag">
                            {language.t(`orchestra.agents.toolkit.role.${engine.role}`)}
                          </span>
                          <span class="agent-engine-state" data-status={engine.status}>
                            <code>{engine.version}</code>
                            {language.t(`orchestra.agents.toolkit.status.${engine.status}`)}
                          </span>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </>
            </Show>
          )}
        </Match>
        <Match when={props.detailFailed}>
          <div class="mx-empty" role="alert">
            <p>{language.t("orchestra.agents.detail.error")}</p>
            <Show when={props.onRetry}>
              <button type="button" class="mx-btn" onClick={props.onRetry}>
                {language.t("orchestra.agents.retry")}
              </button>
            </Show>
          </div>
        </Match>
        <Match when={true}>
          <p class="mx-note">{language.t("orchestra.agents.detail.loading")}</p>
        </Match>
      </Switch>
    </section>
  )
}

export function AgentSkillsPanel(props: {
  agent: Agent
  detail?: AgentDetail
  detailFailed?: boolean
  onRetry?: () => void
}) {
  const language = useLanguage()
  const skills = createMemo(() => agentSkills(props.agent, props.detail))
  return (
    <section class="agent-group">
      <div>
        <h2 class="mx-section">{language.t("orchestra.agents.skills.title")}</h2>
        <p class="mx-note">{language.t("orchestra.agents.skills.note")}</p>
      </div>
      <Show
        when={skills().length}
        fallback={
          <div
            class={props.detail || props.detailFailed ? "mx-empty" : "mx-note"}
            role={props.detailFailed ? "alert" : "status"}
          >
            <p>
              {language.t(
                props.detail
                  ? "orchestra.agents.skills.empty"
                  : props.detailFailed
                    ? "orchestra.agents.detail.error"
                    : "orchestra.agents.detail.loading",
              )}
            </p>
            <Show when={props.detailFailed && props.onRetry}>
              <button type="button" class="mx-btn" onClick={props.onRetry}>
                {language.t("orchestra.agents.retry")}
              </button>
            </Show>
          </div>
        }
      >
        <ul class="agent-list agent-tree">
          <For each={skills()}>{(skill) => <SkillNode skill={skill} root />}</For>
        </ul>
      </Show>
    </section>
  )
}

export function AgentMemoryPanel(props: {
  memory: AgentMemoryState
  memoryHref: string
  onOpenAtlas: () => void
  onRetry?: () => void
}) {
  const language = useLanguage()
  const memory = createMemo(() => {
    if (!props.memory || !("records" in props.memory)) return
    return [...props.memory.records].sort((a, b) => b.seq - a.seq)
  })
  const memoryCount = (kind: string) => memory()?.filter((record) => record.kind === kind).length ?? 0
  const date = (at: string | null) => {
    if (!at) return
    const value = new Date(at)
    return Number.isNaN(value.getTime())
      ? undefined
      : value.toLocaleDateString(language.intl(), { dateStyle: "medium" })
  }
  return (
    <section class="agent-group">
      <div class="agent-group-head">
        <div>
          <h2 class="mx-section">{language.t("orchestra.agents.memory.title")}</h2>
          <p class="mx-note">{language.t("orchestra.agents.memory.note")}</p>
        </div>
        <a
          class="mx-btn"
          href={props.memoryHref}
          onClick={(event) => {
            event.preventDefault()
            props.onOpenAtlas()
          }}
        >
          {language.t("orchestra.agents.memory.open")}
        </a>
      </div>
      <Switch>
        <Match when={memory()}>
          {(records) => (
            <>
              <dl class="agent-stats agent-stats-wide">
                <For
                  each={
                    [
                      ["project", "rules"],
                      ["task", "tasks"],
                      ["pr", "prs"],
                    ] as const
                  }
                >
                  {([kind, label]) => (
                    <div>
                      <dt>{language.t(`orchestra.agents.memory.${label}`)}</dt>
                      <dd>{memoryCount(kind)}</dd>
                    </div>
                  )}
                </For>
              </dl>
              <Show
                when={records().length}
                fallback={<p class="mx-empty">{language.t("orchestra.agents.memory.none")}</p>}
              >
                <ul class="agent-list agent-memory">
                  <For each={records()}>
                    {(record) => (
                      <li>
                        <span class="agent-list-tag">
                          {language.t(
                            record.kind === "project"
                              ? "orchestra.agents.memory.kind.rule"
                              : record.kind === "task"
                                ? "orchestra.agents.memory.kind.task"
                                : record.kind === "pr"
                                  ? "orchestra.agents.memory.kind.pr"
                                  : "orchestra.agents.memory.kind.other",
                          )}
                        </span>
                        <span dir="auto">{record.text}</span>
                        <span class="agent-memory-meta">
                          <Show when={record.scope}>{(scope) => <code>{scope()}</code>}</Show>
                          <Show when={date(record.at)}>
                            {(value) => <time datetime={record.at ?? undefined}>{value()}</time>}
                          </Show>
                        </span>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </>
          )}
        </Match>
        <Match when={props.memory && "missing" in props.memory ? props.memory.missing : undefined}>
          {(missing) => (
            <div class="mx-empty" role={missing() === "error" ? "alert" : "status"}>
              <p>{language.t(`orchestra.agents.memory.missing.${missing()}`)}</p>
              <Show when={missing() === "error" && props.onRetry}>
                <button type="button" class="mx-btn" onClick={props.onRetry}>
                  {language.t("orchestra.agents.retry")}
                </button>
              </Show>
            </div>
          )}
        </Match>
        <Match when={true}>
          <p class="mx-note">{language.t("orchestra.agents.memory.loading")}</p>
        </Match>
      </Switch>
    </section>
  )
}

// A root or branch opens to the nodes below it, as the agent opens them one level at a time; a leaf says when it is opened.
function SkillNode(props: { skill: AgentSkill; root?: boolean }) {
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
