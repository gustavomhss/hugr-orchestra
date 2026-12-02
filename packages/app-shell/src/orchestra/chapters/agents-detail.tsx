import { createMemo, For, Match, onMount, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import type { AgentFileInfo, AgentFileInput } from "@/v2-types"
import { useLanguage } from "@/context/language"
import { agentKey } from "@/context/agent-identity"
import { avatarFromFile } from "../avatars"
import {
  agentDraft,
  agentFileInput,
  agentFileTarget,
  agentUnavailable,
  draftError,
  errorKind,
  errorStatus,
  isMaestro,
  removeInput,
  type ModelGroup,
} from "./agents-roster"
import { AgentPortrait } from "./agents-view"
import { AgentIcon } from "./agents-icon"
import { AgentOverview } from "./agents-overview"
import { tabKeydown } from "../tab-keys"
import {
  agentSkills,
  AgentToolsPanel,
  AgentToolkit,
  AgentSkillsPanel,
  AgentMemoryPanel,
  type AgentDetail,
  type AgentMemoryState,
} from "./agents-capabilities"

const TABS = ["overview", "prompt", "tools", "toolkit", "skills", "memory"] as const
type Tab = (typeof TABS)[number]

// The page for one agent (`/orchestra/agents/<id>`): who it is, what it is told, what it can use and what it remembers.
export function AgentScreen(props: {
  agent: Agent
  agents: readonly Agent[]
  directory: string
  models: readonly ModelGroup[]
  modelsStatus?: "pending" | "error" | "success"
  onRetryModels?: () => void
  status?: { ok: boolean; title?: string; modelIssue?: boolean }
  working?: boolean
  modelName?: string
  detail?: AgentDetail
  detailFailed?: boolean
  onRetryDetail?: () => void
  onRetryMemory?: () => void
  /** Configured MCP servers in this project; each gets one permission row. */
  mcpServers: readonly string[]
  memory: AgentMemoryState
  memoryHref: string
  load: (id: string) => Promise<AgentFileInfo>
  save: (id: string, input: AgentFileInput) => Promise<void>
  onRemoved: (removed: { id: string; name: string }) => void
  onBack: () => void
  onOpenAtlas: () => void
  onChat: () => void
  opening?: boolean
  chatReady?: boolean
}) {
  const language = useLanguage()
  const maestro = isMaestro(props.agent)
  const [state, setState] = createStore({
    tab: "overview" as Tab,
    phase: "loading" as "loading" | "edit" | "confirm",
    file: undefined as AgentFileInfo | undefined,
    loadError: "" as "" | "unsupported" | "failed",
    saving: false,
    saved: false,
    error: "",
    // The draft as last loaded, to tell whether anything changed.
    baseline: "",
  })
  const [draft, setDraft] = createStore(agentDraft(props.agent, undefined))
  const readOnly = () => state.loadError !== "" || state.file?.invalid === true
  const dirty = () => state.phase === "edit" && !readOnly() && JSON.stringify(draft) !== state.baseline
  const relative = (filepath: string) =>
    filepath.startsWith(`${props.directory}/`) ? filepath.slice(props.directory.length + 1) : filepath
  const skills = createMemo(() => agentSkills(props.agent, props.detail))
  const memory = createMemo(() => {
    const memory = props.memory
    if (!memory || !("records" in memory)) return
    return [...memory.records].sort((a, b) => b.seq - a.seq)
  })
  const count = (tab: Tab) => {
    if (tab === "tools") return props.detail?.tools.length
    if (tab === "toolkit") return props.detail?.engines.length
    if (tab === "skills") return props.detail || props.agent.skills?.length ? skills().length : undefined
    if (tab === "memory") return memory()?.length
  }

  const load = () => {
    setState({ phase: "loading", loadError: "" })
    props
      // Agent files are keyed by the stable id; the display name is configurable.
      .load(agentKey(props.agent))
      .then((file) => {
        setDraft(agentDraft(props.agent, file, props.mcpServers))
        setState({ phase: "edit", file, baseline: JSON.stringify(agentDraft(props.agent, file, props.mcpServers)) })
      })
      .catch((error: unknown) => {
        console.error("Could not load agent configuration", error)
        setState({ phase: "edit", loadError: agentUnavailable(error) ? "unsupported" : "failed" })
      })
  }
  onMount(load)

  const saveFailure = (error: unknown) => {
    if (agentUnavailable(error)) return language.t("orchestra.agents.error.unsupported")
    if (errorStatus(error) === 409) return language.t("orchestra.agents.error.conflict")
    const kind = errorKind(error)
    if (kind === "agent_file_case") return language.t("orchestra.agents.error.case")
    if (kind === "agent_file_outside") return language.t("orchestra.agents.error.outside")
    if (kind === "agent_file_unparseable")
      return language.t("orchestra.agents.error.invalid", { path: relative(state.file?.path ?? "") })
    if (kind === "agent_file_protected") return language.t("orchestra.agents.maestroLocked")
    return language.t("orchestra.agents.error.save")
  }
  const notice = () => {
    if (state.loadError === "unsupported") return language.t("orchestra.agents.error.unsupported")
    if (state.loadError === "failed") return language.t("orchestra.agents.error.load")
    if (state.file?.invalid) return language.t("orchestra.agents.error.invalid", { path: relative(state.file.path) })
    return state.error
  }
  const submit = () => {
    if (state.saving || readOnly() || state.phase !== "edit") return
    const problem = draftError(draft, props.agents.map(agentKey), false)
    if (problem) return setState("error", language.t(`orchestra.agents.error.${problem}`))
    setState({ saving: true, error: "", saved: false })
    props
      .save(agentFileTarget(draft, props.agent), agentFileInput(draft, state.file, props.agent))
      .then(() => {
        setState({ saving: false, saved: true })
        load()
      })
      .catch((error: unknown) => {
        console.error("Could not save agent configuration", error)
        setState({ saving: false, error: saveFailure(error) })
      })
  }
  const remove = () => {
    if (state.saving || maestro) return
    // The roster refresh after the write can rewrite this agent in place, so what restoring needs is read first.
    const removed = { id: agentKey(props.agent), name: props.agent.name }
    setState({ saving: true, error: "" })
    props
      .save(agentFileTarget(draft, props.agent), removeInput(state.file))
      .then(() => props.onRemoved(removed))
      .catch((error: unknown) => {
        console.error("Could not save agent configuration", error)
        setState({ saving: false, error: saveFailure(error) })
      })
  }
  const discard = () => {
    setDraft(JSON.parse(state.baseline))
    setState("error", "")
  }

  const upload = (file: File | undefined) => {
    if (!file) return
    avatarFromFile(file).then((avatar) => {
      if (!avatar) return setState("error", language.t("orchestra.agents.avatar.error"))
      setState("error", "")
      setDraft("avatar", avatar)
    })
  }
  const customized = () => state.file?.system !== undefined && draft.system !== ""
  const words = () => draft.system.trim().split(/\s+/).filter(Boolean).length
  const steps = () =>
    props.agent.steps === undefined
      ? language.t("orchestra.agents.stepsUnlimited")
      : props.agent.steps === 1
        ? language.t("orchestra.agents.stepsOne")
        : language.t("orchestra.agents.stepsCount", { count: props.agent.steps })

  return (
    <div class="agent-screen">
      <button type="button" class="mx-link agent-back" onClick={props.onBack} disabled={state.saving}>
        <svg class="agents-ic" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3 5 8l5 5" />
        </svg>
        {language.t("orchestra.agents.back")}
      </button>
      <header class="agent-hero">
        <AgentPortrait
          agent={props.agent}
          avatar={draft.avatar || undefined}
          class="agent-hero-avatar"
          working={props.working}
        />
        <div class="agent-hero-text">
          <h1 id="agents-title">
            <bdi>{props.agent.name}</bdi>
          </h1>
          <p class="agent-hero-desc">{props.agent.description ?? language.t("orchestra.agents.noDescription")}</p>
          <div class="mx-meta">
            <Show when={props.status}>
              {(status) => (
                <span class={status().ok ? "mx-badge good" : "mx-badge bad"} title={status().title}>
                  {status().modelIssue
                    ? language.t("orchestra.agents.modelIssue")
                    : language.t(
                        status().ok
                          ? props.working
                            ? "orchestra.agents.filter.working"
                            : "orchestra.agents.available"
                          : "orchestra.agents.providerMissing",
                      )}
                </span>
              )}
            </Show>
            <span class="mx-badge">
              {language.t(
                props.agent.mode === "subagent" ? "orchestra.agents.kind.subagent" : "orchestra.agents.kind.primary",
              )}
            </span>
            <span
              class="mx-badge"
              title={props.agent.model ? `${props.agent.model.providerID}/${props.agent.model.modelID}` : undefined}
            >
              <bdi>{props.modelName ?? props.agent.model?.modelID ?? language.t("orchestra.agents.defaultModel")}</bdi>
            </span>
            <span class="mx-badge">{steps()}</span>
          </div>
        </div>
        <Show when={maestro}>
          <button
            type="button"
            class="mx-btn"
            disabled={props.opening || props.chatReady === false}
            onClick={props.onChat}
          >
            {language.t("orchestra.agents.openChat")}
          </button>
        </Show>
      </header>

      <div
        class="agent-tabs"
        role="tablist"
        aria-label={language.t("orchestra.agents.sections")}
        onKeyDown={tabKeydown}
      >
        <For each={TABS}>
          {(tab) => (
            <button
              type="button"
              role="tab"
              id={`agent-tab-${tab}`}
              aria-selected={state.tab === tab}
              aria-controls="agent-panel"
              tabIndex={state.tab === tab ? 0 : -1}
              onClick={() => setState("tab", tab)}
            >
              <AgentIcon name={tab} />
              {language.t(`orchestra.agents.tab.${tab}`)}
              <Show when={count(tab) !== undefined}>
                <span class="agent-tab-count">{count(tab)}</span>
              </Show>
            </button>
          )}
        </For>
      </div>

      <p class="mx-error" role="alert" hidden={!notice()}>
        {notice()}
      </p>
      <Show when={state.loadError === "failed"}>
        <p>
          <button type="button" class="mx-btn" onClick={load}>
            {language.t("orchestra.agents.retry")}
          </button>
        </p>
      </Show>

      <form
        id="agent-panel"
        class="agent-panel"
        role="tabpanel"
        aria-labelledby={`agent-tab-${state.tab}`}
        autocomplete="off"
        aria-busy={state.saving}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Show
          when={state.phase !== "loading"}
          fallback={<p class="mx-note">{language.t("orchestra.agents.loadingFile")}</p>}
        >
          <fieldset
            class="agents-fieldset"
            disabled={state.saving || (readOnly() && (state.tab === "overview" || state.tab === "prompt"))}
          >
            <Switch>
              <Match when={state.tab === "overview"}>
                <AgentOverview
                  agent={props.agent}
                  draft={draft}
                  setDraft={setDraft}
                  models={props.models}
                  modelsStatus={props.modelsStatus}
                  onRetryModels={props.onRetryModels}
                  onUpload={upload}
                />
                <Show when={!maestro && !readOnly()}>
                  <section class="agent-group agent-danger" aria-labelledby="agent-remove-title">
                    <div class="agent-group-head">
                      <div>
                        <h2 id="agent-remove-title" class="mx-section">
                          {language.t("orchestra.agents.remove")}
                        </h2>
                        <p class="mx-note">
                          {state.phase === "confirm"
                            ? language.t("orchestra.agents.removeNote", {
                                name: props.agent.name,
                                path: relative(state.file?.path ?? ""),
                              })
                            : language.t("orchestra.agents.removeDetail")}
                        </p>
                      </div>
                      <div class="agent-group-actions">
                        <Show
                          when={state.phase === "confirm"}
                          fallback={
                            <button
                              type="button"
                              class="mx-btn"
                              onClick={() => setState({ phase: "confirm", error: "" })}
                            >
                              {language.t("orchestra.agents.remove")}
                            </button>
                          }
                        >
                          <button type="button" class="mx-btn" onClick={() => setState("phase", "edit")}>
                            {language.t("orchestra.agents.cancel")}
                          </button>
                          <button type="button" class="mx-btn agent-remove" onClick={remove}>
                            {language.t("orchestra.agents.removeConfirm", { name: props.agent.name })}
                          </button>
                        </Show>
                      </div>
                    </div>
                  </section>
                </Show>
              </Match>

              <Match when={state.tab === "prompt"}>
                <section class="agent-group">
                  <div class="agent-group-head">
                    <div>
                      <h2 class="mx-section" id="agent-prompt-title">
                        {language.t("orchestra.agents.field.system")}
                      </h2>
                      <p class="mx-note">{language.t("orchestra.agents.promptNote")}</p>
                    </div>
                    <span class="mx-badge">
                      {language.t(customized() ? "orchestra.agents.prompt.custom" : "orchestra.agents.prompt.builtin")}
                    </span>
                  </div>
                  <textarea
                    name="system"
                    class="agent-prompt"
                    aria-labelledby="agent-prompt-title"
                    dir="auto"
                    spellcheck={false}
                    placeholder={language.t("orchestra.agents.prompt.placeholder")}
                    value={draft.system}
                    onInput={(event) => setDraft("system", event.currentTarget.value)}
                  />
                  <div class="agent-prompt-foot">
                    <span class="mx-note">
                      {language.t("orchestra.agents.prompt.size", {
                        words: words().toLocaleString(language.intl()),
                        chars: draft.system.length.toLocaleString(language.intl()),
                      })}
                    </span>
                    <Show when={state.file?.system !== undefined}>
                      <button
                        type="button"
                        class="mx-btn"
                        disabled={draft.system === ""}
                        onClick={() => setDraft("system", "")}
                      >
                        {language.t("orchestra.agents.prompt.reset")}
                      </button>
                    </Show>
                  </div>
                  <Show when={state.file?.system !== undefined && draft.system === ""}>
                    <p class="mx-note" role="status">
                      {language.t("orchestra.agents.prompt.resetNote")}
                    </p>
                  </Show>
                </section>
              </Match>

              <Match when={state.tab === "tools"}>
                <AgentToolsPanel
                  disabled={readOnly() || state.saving}
                  detail={props.detail}
                  detailFailed={props.detailFailed}
                  onRetry={props.onRetryDetail}
                  rules={props.agent.permission}
                  file={state.file?.permission}
                  draft={draft.permission}
                  servers={props.mcpServers}
                  onChange={(tool, choice) => setDraft("permission", tool, choice)}
                />
              </Match>

              <Match when={state.tab === "toolkit"}>
                <AgentToolkit detail={props.detail} detailFailed={props.detailFailed} onRetry={props.onRetryDetail} />
              </Match>

              <Match when={state.tab === "skills"}>
                <AgentSkillsPanel
                  agent={props.agent}
                  detail={props.detail}
                  detailFailed={props.detailFailed}
                  onRetry={props.onRetryDetail}
                />
              </Match>

              <Match when={state.tab === "memory"}>
                <AgentMemoryPanel
                  memory={props.memory}
                  memoryHref={props.memoryHref}
                  onOpenAtlas={props.onOpenAtlas}
                  onRetry={props.onRetryMemory}
                />
              </Match>
            </Switch>
          </fieldset>
        </Show>
        <Show when={dirty() || state.saving}>
          <div class="agent-savebar" role="region" aria-label={language.t("orchestra.agents.unsaved")}>
            <span>{language.t("orchestra.agents.unsaved")}</span>
            <button type="button" class="mx-btn" disabled={state.saving} onClick={discard}>
              {language.t("orchestra.agents.discard")}
            </button>
            <button type="submit" class="mx-btn primary" disabled={state.saving}>
              {language.t(state.saving ? "orchestra.agents.saving" : "orchestra.agents.save")}
            </button>
          </div>
        </Show>
        <Show when={state.saved && !dirty()}>
          <p class="mx-note agent-saved" role="status">
            {language.t("orchestra.agents.savedNote")}
          </p>
        </Show>
      </form>
    </div>
  )
}
