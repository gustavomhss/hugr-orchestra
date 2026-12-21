import { createEffect, createMemo, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import type { AgentFileInfo, AgentFileInput } from "@/v2-types"
import { getFilename } from "@orchestra/core/util/path"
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
  configurableAgent,
  editablePermissions,
  agentRole,
  removeInput,
  type ModelGroup,
} from "./agents-roster"
import { AgentProfile, AgentPromptEditor } from "./agents-profile"
import { AgentPortrait, AgentToolPermissions, AgentResolvedPermissions } from "./agents-view"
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

const TABS = ["overview", "configuration", "capabilities"] as const
const CAPABILITIES = ["tools", "toolkit", "skills", "memory"] as const
type Capability = (typeof CAPABILITIES)[number]
type Tab = (typeof TABS)[number]

// The page for one agent (`/orchestra/agents/<id>`): who it is, what it is told, what it can use and what it remembers.
export function AgentScreen(props: {
  agent: Agent
  focusHeading: boolean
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
  onMemoryRequested: () => void
  /** Configured MCP servers in this project; each gets one permission row. */
  mcpServers: readonly string[]
  memory: AgentMemoryState
  memoryHref: string
  load: (id: string) => Promise<AgentFileInfo>
  save: (id: string, input: AgentFileInput) => Promise<void>
  onRemoved: (removed: { id: string; name: string }) => void
  onDraftState: (dirty: boolean, saving: boolean) => void
  onBack: () => void
  onOpenAtlas: () => void
  onChat: () => void
  opening?: boolean
  chatReady?: boolean
}) {
  const language = useLanguage()
  const maestro = isMaestro(props.agent)
  const view = { element: undefined as HTMLDivElement | undefined, heading: undefined as HTMLHeadingElement | undefined }
  const [state, setState] = createStore({
    tab: "overview" as Tab,
    capability: "tools" as Capability,
    visited: { tools: false, toolkit: false, skills: false },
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
  const dirty = () => state.phase !== "loading" && !readOnly() && JSON.stringify(draft) !== state.baseline
  const relative = (filepath: string) =>
    filepath.startsWith(`${props.directory}/`) ? filepath.slice(props.directory.length + 1) : filepath
  const skills = createMemo(() => agentSkills(props.agent, props.detail))
  const memory = createMemo(() => {
    const memory = props.memory
    if (!memory || !("records" in memory)) return
    return [...memory.records].sort((a, b) => b.seq - a.seq)
  })
  const count = (tab: Capability) => {
    if (tab === "tools") return props.detail?.tools.length
    if (tab === "toolkit") return props.detail?.engines.length
    if (tab === "skills") return props.detail ? skills().length : undefined
    if (tab === "memory") return memory()?.length
  }

  let focusFrame: number | undefined
  onCleanup(() => {
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame)
  })
  const focusAfterLayout = (target: () => HTMLElement | null | undefined) => {
    const trigger = document.activeElement
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame)
    // Tab changes can unmount the trigger. Respect any focus the user has already moved.
    focusFrame = requestAnimationFrame(() => {
      focusFrame = undefined
      if (document.activeElement === trigger || document.activeElement === document.body) target()?.focus()
    })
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
  onMount(() => {
    if (props.focusHeading && !view.element?.contains(document.activeElement)) {
      focusAfterLayout(() => view.heading)
    }
    load()
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty() && !state.saving) return
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", beforeUnload)
    onCleanup(() => window.removeEventListener("beforeunload", beforeUnload))
  })

  const saveFailure = (error: unknown) => {
    if (agentUnavailable(error)) return language.t("orchestra.agents.error.unsupported")
    if (errorStatus(error) === 409) return language.t("orchestra.agents.error.conflict")
    const kind = errorKind(error)
    if (kind === "agent_file_case") return language.t("orchestra.agents.error.case")
    if (kind === "agent_file_outside") return language.t("orchestra.agents.error.outside")
    if (kind === "agent_file_unparseable")
      return language.t("orchestra.agents.error.invalid", { path: relative(state.file?.path ?? "") })
    if (kind === "agent_file_protected")
      return language.t(maestro ? "orchestra.agents.maestroLocked" : "orchestra.agents.nativeLocked")
    return language.t("orchestra.agents.error.save")
  }
  const notice = () => {
    if (state.loadError === "unsupported") return language.t("orchestra.agents.error.unsupported")
    if (state.loadError === "failed") return language.t("orchestra.agents.error.load")
    if (state.file?.invalid) return language.t("orchestra.agents.error.invalid", { path: relative(state.file.path) })
    return state.error
  }
  const submit = () => {
    if (state.saving || readOnly() || state.phase !== "edit" || !dirty()) return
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
    if (state.saving || !configurableAgent(props.agent)) return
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
  createEffect(() => props.onDraftState(dirty(), state.saving))
  onCleanup(() => props.onDraftState(false, false))
  createEffect(() => {
    if (state.tab !== "capabilities") return
    if (state.capability === "memory") return props.onMemoryRequested()
    setState("visited", state.capability, true)
  })
  const selectCapability = (capability: Capability) => {
    focusAfterLayout(() => view.element?.querySelector<HTMLButtonElement>(`#agent-capability-${capability}`))
    setState({ tab: "capabilities", capability })
  }

  return (
    <div ref={(element) => (view.element = element)} class="agent-screen">
      <div class="agent-compact-navigation">
        <button type="button" class="mx-link agent-back" onClick={props.onBack} disabled={state.saving}>
          <AgentIcon name="back" />
          {language.t("orchestra.agents.back")}
        </button>
        <span class="agent-project" title={props.directory}>
          <bdi>{getFilename(props.directory) || props.directory}</bdi>
        </span>
      </div>
      <header class="agent-hero">
        <AgentPortrait agent={props.agent} avatar={draft.avatar} class="agent-hero-avatar" working={props.working} />
        <div class="agent-hero-text">
          <div class="agent-identity-meta">
            <span class="agent-role">{language.t(`orchestra.agents.kind.${agentRole(props.agent)}`)}</span>
            <span class="agent-origin">
              {language.t(
                props.agent.native === true
                  ? "orchestra.agents.native"
                  : props.agent.native === false
                    ? "orchestra.agents.configurable"
                    : "orchestra.agents.sourceUnknown",
              )}
            </span>
          </div>
          <h2 ref={(element) => { view.heading = element }} tabIndex={-1}>
            <bdi>{maestro ? language.t("orchestra.nav.maestro") : props.agent.name}</bdi>
          </h2>
          <Show when={props.working !== undefined}>
            <span class="agent-activity" data-active={props.working || undefined} role="status">
              {language.t(props.working ? "orchestra.agents.activity.active" : "orchestra.agents.activity.idle")}
            </span>
          </Show>
        </div>
        <Show when={maestro}>
          <button
            type="button"
            class="mx-btn primary"
            disabled={state.saving || props.opening || props.chatReady === false}
            onClick={props.onChat}
          >
            {language.t("orchestra.agents.openChat")}
            <AgentIcon name="arrow" />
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
              {language.t(`orchestra.agents.tab.${tab}`)}
            </button>
          )}
        </For>
      </div>
      <p class="mx-error" role="alert" dir="auto" hidden={!notice()}>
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
        <Switch>
          <Match when={state.tab === "overview"}>
            <AgentProfile
              agent={props.agent}
              modelName={props.modelName}
              modelIssue={props.status?.ok === false ? props.status.title : undefined}
              file={state.file}
              fileReady={state.phase !== "loading" && !readOnly()}
              fileLoading={state.phase === "loading"}
              onConfigure={() => {
                focusAfterLayout(() => view.element?.querySelector<HTMLButtonElement>("#agent-tab-configuration"))
                setState("tab", "configuration")
              }}
              onCapability={selectCapability}
            />
          </Match>
          <Match when={state.tab === "configuration"}>
            <Show
              when={state.phase !== "loading"}
              fallback={<p class="mx-note" role="status">{language.t("orchestra.agents.loadingFile")}</p>}
            >
              <fieldset class="agents-fieldset" disabled={state.saving || readOnly()}>
                <AgentOverview
                  agent={props.agent}
                  draft={draft}
                  setDraft={setDraft}
                  models={props.models}
                  modelsStatus={props.modelsStatus}
                  onRetryModels={props.onRetryModels}
                  onUpload={upload}
                />
                <details class="agent-disclosure">
                  <summary>
                    {language.t("orchestra.agents.field.system")}
                    <AgentIcon name="chevron" />
                  </summary>
                  <AgentPromptEditor
                    file={state.file}
                    inherited={props.agent.prompt ?? ""}
                    system={draft.system}
                    onChange={(value) => setDraft("system", value)}
                  />
                </details>
                <details class="agent-disclosure">
                  <summary>
                    {language.t("orchestra.agents.toolPermissions")}
                    <AgentIcon name="chevron" />
                  </summary>
                  <Show
                    when={editablePermissions(props.agent)}
                    fallback={<AgentResolvedPermissions agent={props.agent} />}
                  >
                    <p class="mx-note">{language.t("orchestra.agents.toolPermissionsNote")}</p>
                    <AgentToolPermissions
                      rules={props.agent.permission}
                      file={state.file?.permission}
                      filePath={state.file?.path}
                      draft={draft.permission}
                      servers={props.mcpServers}
                      onChange={(tool, choice) => setDraft("permission", tool, choice)}
                    />
                  </Show>
                </details>
                <Show when={configurableAgent(props.agent) && !readOnly()}>
                  <details class="agent-disclosure agent-danger">
                    <summary>
                      {language.t("orchestra.agents.remove")}
                      <AgentIcon name="chevron" />
                    </summary>
                    <p class="mx-note">
                      {state.phase === "confirm"
                        ? language.t("orchestra.agents.removeNote", {
                            name: props.agent.name,
                            path: relative(state.file?.path ?? ""),
                          })
                        : language.t("orchestra.agents.removeDetail")}
                    </p>
                    <div class="agent-group-actions">
                      <Show
                        when={state.phase === "confirm"}
                        fallback={
                          <button
                            type="button"
                            class="mx-btn agent-remove"
                            onClick={() => setState("phase", "confirm")}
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
                  </details>
                </Show>
              </fieldset>
            </Show>
          </Match>
          <Match when={state.tab === "capabilities"}>
            <div
              class="agent-capability-tabs"
              role="tablist"
              aria-label={language.t("orchestra.agents.capabilities")}
              onKeyDown={tabKeydown}
            >
              <For each={CAPABILITIES}>
                {(tab) => (
                  <button
                    type="button"
                    role="tab"
                    id={`agent-capability-${tab}`}
                    aria-selected={state.capability === tab}
                    aria-controls="agent-capability-panel"
                    tabIndex={state.capability === tab ? 0 : -1}
                    onClick={() => setState("capability", tab)}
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
            <div
              id="agent-capability-panel"
              role="tabpanel"
              aria-labelledby={`agent-capability-${state.capability}`}
              onKeyDown={(event) => {
                if (
                  event.key !== "Enter" ||
                  !(event.target instanceof HTMLInputElement) ||
                  event.target.type !== "search"
                )
                  return
                // Capability searches share the configuration form; Enter must not save its pending draft.
                event.preventDefault()
              }}
            >
              <Show when={state.visited.tools}>
                <div hidden={state.capability !== "tools"} inert={state.capability !== "tools"}>
                  <AgentToolsPanel
                    detail={props.detail}
                    detailFailed={props.detailFailed}
                    onRetry={props.onRetryDetail}
                  />
                </div>
              </Show>
              <Show when={state.visited.toolkit}>
                <div hidden={state.capability !== "toolkit"} inert={state.capability !== "toolkit"}>
                  <AgentToolkit detail={props.detail} detailFailed={props.detailFailed} onRetry={props.onRetryDetail} />
                </div>
              </Show>
              <Show when={state.visited.skills}>
                <div hidden={state.capability !== "skills"} inert={state.capability !== "skills"}>
                  <AgentSkillsPanel
                    agent={props.agent}
                    detail={props.detail}
                    detailFailed={props.detailFailed}
                    onRetry={props.onRetryDetail}
                  />
                </div>
              </Show>
              <Show when={state.capability === "memory"}>
                <AgentMemoryPanel
                  memory={props.memory}
                  memoryHref={props.memoryHref}
                  onOpenAtlas={props.onOpenAtlas}
                  onRetry={props.onRetryMemory}
                />
              </Show>
            </div>
          </Match>
        </Switch>
        <Show when={dirty() || state.saving}>
          <div class="agent-savebar" role="region" aria-label={language.t("orchestra.agents.unsaved")}>
            <span role="status">{language.t("orchestra.agents.unsaved")}</span>
            <button type="button" class="mx-btn" disabled={state.saving} onClick={discard}>
              {language.t("orchestra.agents.discard")}
            </button>
            <button type="submit" class="mx-btn primary" disabled={state.saving || state.phase !== "edit"}>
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
