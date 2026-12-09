import { createMemo, For, Match, Show, Switch } from "solid-js"
import type { AgentsDetailOutput } from "@orchestra/client"
import { useLanguage } from "@/context/language"
import type { AtlasSnapshot } from "./atlas/atlas-types"

export { agentSkills } from "./agents-skill-model"
export type { AgentSkill } from "./agents-skill-model"
export { AgentToolsPanel, AgentToolkit } from "./agents-tools"
export { AgentSkillsPanel } from "./agents-skill-tree"

export type AgentDetail = AgentsDetailOutput["data"]
export type AgentMemory = AtlasSnapshot["memory"][string]
/** The agent's Atlas records: undefined while the snapshot loads, a reason when there is no store to read. */
export type AgentMemoryState = { records: AgentMemory } | { missing: "empty" | "unsupported" | "error" } | undefined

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
                fallback={<p class="mx-empty" role="status">{language.t("orchestra.agents.memory.none")}</p>}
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
                          <Show when={record.scope}>{(scope) => <code dir="ltr" title={scope()}>{scope()}</code>}</Show>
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
          <p class="mx-note" role="status">{language.t("orchestra.agents.memory.loading")}</p>
        </Match>
      </Switch>
    </section>
  )
}
