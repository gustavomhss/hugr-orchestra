import { createMemo, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import type { AgentDetail } from "./agents-capabilities"
import { AgentIcon } from "./agents-icon"
import "./agents-tools.css"

const TOOLKIT_ROLES = ["generator", "check", "indexer", "oracle"] as const

export function AgentToolsPanel(props: { detail?: AgentDetail; detailFailed?: boolean; onRetry?: () => void }) {
  const language = useLanguage()
  const [state, setState] = createStore({ search: "" })
  const input = { element: undefined as HTMLInputElement | undefined }
  const query = createMemo(() => state.search.trim().toLocaleLowerCase())
  const tools = createMemo(() =>
    (props.detail?.tools ?? [])
      .filter(
        (tool) =>
          !query() || [tool.name, tool.description].some((value) => value.toLocaleLowerCase().includes(query())),
      )
      .toSorted((a, b) => a.name.localeCompare(b.name)),
  )
  const clear = () => {
    setState("search", "")
    input.element?.focus()
  }

  return (
    <section class="agent-group agent-resource-browser agent-tools-browser" aria-labelledby="agent-tools-title">
      <div class="agent-resource-heading">
        <h2 id="agent-tools-title" class="mx-section">
          {language.t("orchestra.agents.tools.title")}
        </h2>
        <p class="mx-note">{language.t("orchestra.agents.tools.note")}</p>
      </div>
      <Show when={props.detail && props.detailFailed}>
        <AgentDetailFailure cached onRetry={props.onRetry} />
      </Show>
      <Switch>
        <Match when={props.detail}>
          {(detail) => (
            <Show
              when={detail().tools.length}
              fallback={
                <div class="mx-empty" role="status">
                  <strong>{language.t("orchestra.agents.tools.empty")}</strong>
                </div>
              }
            >
              <div class="agent-resource-controls">
                <div class="agent-resource-toolbar">
                  <label class="agents-search agent-resource-search">
                    <AgentIcon name="search" />
                    <input
                      ref={(element) => {
                        input.element = element
                      }}
                      type="search"
                      dir="auto"
                      value={state.search}
                      aria-label={language.t("orchestra.agents.searchTools")}
                      placeholder={language.t("orchestra.agents.searchTools")}
                      onInput={(event) => setState("search", event.currentTarget.value)}
                    />
                  </label>
                  <Show when={state.search}>
                    <button type="button" class="mx-btn agent-resource-clear" onClick={clear}>
                      <AgentIcon name="close" />
                      {language.t("orchestra.agents.toolsBrowser.clearSearch")}
                    </button>
                  </Show>
                </div>
                <p class="agent-resource-count" role="status">
                  {language.t("orchestra.agents.toolsBrowser.results", {
                    visible: tools().length.toLocaleString(language.intl()),
                    total: detail().tools.length.toLocaleString(language.intl()),
                  })}
                </p>
              </div>
              <Show
                when={tools().length}
                fallback={
                  <div class="mx-empty" role="status">
                    <strong>{language.t("orchestra.agents.noCapabilities")}</strong>
                    <p>{language.t("orchestra.agents.toolsBrowser.noMatchesHint")}</p>
                  </div>
                }
              >
                <ul class="agent-list agent-resource-grid" aria-label={language.t("orchestra.agents.tools.title")}>
                  <For each={tools()}>
                    {(tool) => (
                      <li data-tool-name={tool.name}>
                        <details class="agent-resource-card agent-tool-card">
                          <summary
                            aria-label={language.t("orchestra.agents.toolsBrowser.details", { name: tool.name })}
                          >
                            <span class="agent-resource-mark">
                              <AgentIcon name="tools" />
                            </span>
                            <span class="agent-resource-identity">
                              <code class="agent-resource-name" dir="ltr" title={tool.name}>
                                {tool.name}
                              </code>
                              <span class="agent-resource-preview" dir="auto">
                                {tool.description
                                  .split(/\r?\n/)
                                  .find((line) => line.trim())
                                  ?.trim() || language.t("orchestra.agents.noDescription")}
                              </span>
                            </span>
                            <AgentIcon name="chevron" class="agent-resource-disclosure" />
                          </summary>
                          <div class="agent-resource-body">
                            <span class="agent-resource-label">
                              {language.t("orchestra.agents.toolsBrowser.fullDescription")}
                            </span>
                            <p class="agent-resource-description" dir="auto">
                              {tool.description || language.t("orchestra.agents.noDescription")}
                            </p>
                          </div>
                        </details>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
          )}
        </Match>
        <Match when={props.detailFailed}>
          <AgentDetailFailure onRetry={props.onRetry} />
        </Match>
        <Match when={true}>
          <p class="mx-note" role="status">
            {language.t("orchestra.agents.detail.loading")}
          </p>
        </Match>
      </Switch>
    </section>
  )
}

export function AgentToolkit(props: { detail?: AgentDetail; detailFailed?: boolean; onRetry?: () => void }) {
  const language = useLanguage()
  const [state, setState] = createStore({
    search: "",
    role: "all" as "all" | (typeof TOOLKIT_ROLES)[number],
  })
  const input = { element: undefined as HTMLInputElement | undefined }
  const query = createMemo(() => state.search.trim().toLocaleLowerCase())
  // A refresh can remove a role; keep its selected filter visible until the person clears it.
  const roles = createMemo(() =>
    TOOLKIT_ROLES.filter((role) => state.role === role || props.detail?.engines.some((engine) => engine.role === role)),
  )
  const engines = createMemo(() =>
    (props.detail?.engines ?? [])
      .filter(
        (engine) =>
          (state.role === "all" || engine.role === state.role) &&
          (!query() ||
            [
              engine.id,
              engine.input,
              engine.role,
              engine.version,
              engine.license,
              engine.upstream,
              language.t(`orchestra.agents.toolkit.role.${engine.role}`),
              language.t(`orchestra.agents.toolkit.status.${engine.status}`),
            ].some((value) => value.toLocaleLowerCase().includes(query()))),
      )
      .toSorted((a, b) => a.id.localeCompare(b.id)),
  )
  const clear = () => {
    setState({ search: "", role: "all" })
    input.element?.focus()
  }

  return (
    <section class="agent-group agent-resource-browser agent-toolkit-browser" aria-labelledby="agent-toolkit-title">
      <div class="agent-resource-heading">
        <h2 id="agent-toolkit-title" class="mx-section">
          {language.t("orchestra.agents.toolkit.engines")}
        </h2>
        <p class="mx-note">{language.t("orchestra.agents.toolkit.enginesNote")}</p>
      </div>
      <Show when={props.detail && props.detailFailed}>
        <AgentDetailFailure cached onRetry={props.onRetry} />
      </Show>
      <Switch>
        <Match when={props.detail}>
          {(detail) => (
            <Show
              when={detail().engines.length}
              fallback={
                <div class="mx-empty" role="status">
                  <strong>{language.t("orchestra.agents.toolkit.noEngines")}</strong>
                </div>
              }
            >
              <div class="agent-resource-controls">
                <div class="agent-resource-toolbar">
                  <label class="agents-search agent-resource-search">
                    <AgentIcon name="search" />
                    <input
                      ref={(element) => {
                        input.element = element
                      }}
                      type="search"
                      dir="auto"
                      value={state.search}
                      aria-label={language.t("orchestra.agents.searchToolkit")}
                      placeholder={language.t("orchestra.agents.searchToolkit")}
                      onInput={(event) => setState("search", event.currentTarget.value)}
                    />
                  </label>
                  <Show when={state.search || state.role !== "all"}>
                    <button type="button" class="mx-btn agent-resource-clear" onClick={clear}>
                      <AgentIcon name="close" />
                      {language.t("orchestra.agents.clearFilters")}
                    </button>
                  </Show>
                </div>
                <div class="agent-resource-filterbar">
                  <div
                    class="agent-resource-filters"
                    role="group"
                    aria-label={language.t("orchestra.agents.toolkitBrowser.filterRole")}
                  >
                    <button type="button" aria-pressed={state.role === "all"} onClick={() => setState("role", "all")}>
                      {language.t("orchestra.agents.toolkitBrowser.allRoles")}
                    </button>
                    <For each={roles()}>
                      {(role) => (
                        <button type="button" aria-pressed={state.role === role} onClick={() => setState("role", role)}>
                          {language.t(`orchestra.agents.toolkit.role.${role}`)}
                        </button>
                      )}
                    </For>
                  </div>
                  <p class="agent-resource-count" role="status">
                    {language.t("orchestra.agents.toolsBrowser.results", {
                      visible: engines().length.toLocaleString(language.intl()),
                      total: detail().engines.length.toLocaleString(language.intl()),
                    })}
                  </p>
                </div>
              </div>
              <Show
                when={engines().length}
                fallback={
                  <div class="mx-empty" role="status">
                    <strong>{language.t("orchestra.agents.noCapabilities")}</strong>
                    <p>{language.t("orchestra.agents.toolkitBrowser.noMatchesHint")}</p>
                  </div>
                }
              >
                <ul class="agent-list agent-resource-grid" aria-label={language.t("orchestra.agents.toolkit.engines")}>
                  <For each={engines()}>
                    {(engine) => (
                      <li data-engine-id={engine.id}>
                        <article class="agent-resource-card agent-engine-card">
                          <header class="agent-engine-heading">
                            <span class="agent-resource-mark">
                              <AgentIcon name="toolkit" />
                            </span>
                            <div class="agent-resource-identity">
                              <h3 class="agent-resource-name">
                                <code dir="ltr" title={engine.id}>{engine.id}</code>
                              </h3>
                              <span class="agent-engine-role">
                                {language.t(`orchestra.agents.toolkit.role.${engine.role}`)}
                              </span>
                            </div>
                            <span
                              class="mx-badge agent-engine-status"
                              classList={{ good: engine.status === "ready", bad: engine.status === "failed" }}
                              data-status={engine.status}
                            >
                              {language.t(`orchestra.agents.toolkit.status.${engine.status}`)}
                            </span>
                          </header>
                          <p class="agent-engine-input" dir="auto">
                            {engine.input}
                          </p>
                          <dl class="agent-engine-facts">
                            <div>
                              <dt>{language.t("orchestra.agents.toolkitBrowser.version")}</dt>
                              <dd>
                                <code dir="ltr" title={engine.version}>{engine.version}</code>
                              </dd>
                            </div>
                            <div>
                              <dt>{language.t("orchestra.agents.toolkitBrowser.license")}</dt>
                              <dd>
                                <code dir="ltr">{engine.license}</code>
                              </dd>
                            </div>
                            <div class="agent-engine-upstream">
                              <dt>{language.t("orchestra.agents.toolkitBrowser.upstream")}</dt>
                              <dd>
                                <Show
                                  when={/^https?:\/\//i.test(engine.upstream)}
                                  fallback={<span dir="auto">{engine.upstream}</span>}
                                >
                                  <a
                                    href={engine.upstream}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={language.t("orchestra.agents.toolkitBrowser.sourceFor", {
                                      name: engine.id,
                                    })}
                                  >
                                    <span dir="ltr">{engine.upstream}</span>
                                    <AgentIcon name="arrow" />
                                  </a>
                                </Show>
                              </dd>
                            </div>
                          </dl>
                        </article>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
          )}
        </Match>
        <Match when={props.detailFailed}>
          <AgentDetailFailure onRetry={props.onRetry} />
        </Match>
        <Match when={true}>
          <p class="mx-note" role="status">
            {language.t("orchestra.agents.detail.loading")}
          </p>
        </Match>
      </Switch>
    </section>
  )
}

function AgentDetailFailure(props: { cached?: boolean; onRetry?: () => void }) {
  const language = useLanguage()
  return (
    <div class="mx-empty" classList={{ "agent-resource-refresh-error": props.cached }} role="alert">
      <strong>
        {language.t(props.cached ? "orchestra.agents.toolsBrowser.refreshError" : "orchestra.agents.detail.error")}
      </strong>
      <Show when={props.onRetry}>
        <button type="button" class="mx-btn" onClick={props.onRetry}>
          {language.t("orchestra.agents.retry")}
        </button>
      </Show>
    </div>
  )
}
