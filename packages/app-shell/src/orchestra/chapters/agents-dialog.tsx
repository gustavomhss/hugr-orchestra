import { For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import type { AgentFileInfo, AgentFileInput } from "@/v2-types"
import { useLanguage } from "@/context/language"
import { backdropDismiss } from "./dialog-backdrop"
import { AgentResolvedPermissions } from "./agents-view"
import { AgentIcon } from "./agents-icon"
import { agentKey } from "@/context/agent-identity"
import { AVATAR_LIBRARY, avatarFromFile, avatarUrl } from "../avatars"
import {
  AGENT_MODES,
  agentAvatar,
  agentDraft,
  agentFileInput,
  agentFileTarget,
  agentUnavailable,
  draftError,
  errorKind,
  errorStatus,
  inheritedAction,
  isMaestro,
  configurableAgent,
  editablePermissions,
  PERMISSION_TOOLS,
  permissionChoice,
  removeInput,
  restoreInput,
  type PermissionChoice,
  type ModelGroup,
} from "./agents-roster"

export type { ModelGroup } from "./agents-roster"

// Native modal editor; write failures stay in the same focus and dismissal boundary.
export function AgentDialog(props: {
  agent?: Agent
  agents: readonly Agent[]
  directory: string
  models: readonly ModelGroup[]
  modelsStatus?: "pending" | "error" | "success"
  onRetryModels?: () => void
  load: (id: string) => Promise<AgentFileInfo>
  save: (id: string, input: AgentFileInput) => Promise<void>
  // Called once a Remove has been written, so the page can offer to take it back.
  onRemoved?: (removed: { id: string; name: string }) => void
  onClose: () => void
  onLeaveGuard?: (guard: ((proceed: () => void) => boolean) | undefined) => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({
    phase: (props.agent ? "loading" : "edit") as "loading" | "edit" | "confirm" | "restore",
    file: undefined as AgentFileInfo | undefined,
    loadError: "" as "" | "unsupported" | "failed",
    saving: false,
    discarding: false,
    baseline: JSON.stringify(agentDraft(props.agent, undefined)),
    error: "",
  })
  const [draft, setDraft] = createStore(agentDraft(props.agent, undefined))
  const maestro = isMaestro(props.agent)
  // Focus goes back to the button that opened the dialog; the roster stays mounted underneath.
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  const life = {
    open: true,
    element: undefined as HTMLDialogElement | undefined,
    proceed: undefined as (() => void) | undefined,
  }
  onCleanup(() => {
    life.open = false
    props.onLeaveGuard?.(undefined)
  })
  const finish = () => {
    if (!life.open) return
    life.open = false
    life.element?.close()
    props.onClose()
    if (opener?.isConnected) opener.focus()
  }
  // A person closing the dialog never abandons a write in flight: a late failure would have no dialog to show it in.
  const leave = (proceed: () => void) => {
    if (!life.open) return true
    if (state.saving) return false
    if (!dirty()) return true
    life.proceed = proceed
    setState("discarding", true)
    queueMicrotask(() => life.element?.querySelector<HTMLButtonElement>("#agents-dialog-keep-editing")?.focus())
    return false
  }
  const dismiss = () => {
    if (leave(finish)) finish()
  }
  const complete = () => {
    const proceed = life.proceed
    life.proceed = undefined
    finish()
    proceed?.()
  }
  const readOnly = () => state.loadError !== "" || state.file?.invalid === true
  const dirty = () => state.phase !== "loading" && !readOnly() && JSON.stringify(draft) !== state.baseline
  const relative = (filepath: string) =>
    filepath.startsWith(`${props.directory}/`) ? filepath.slice(props.directory.length + 1) : filepath
  const saveFailure = (error: unknown) => {
    if (agentUnavailable(error)) return language.t("orchestra.agents.error.unsupported")
    if (errorStatus(error) === 409) return language.t("orchestra.agents.error.conflict")
    const kind = errorKind(error)
    if (kind === "agent_file_case") return language.t("orchestra.agents.error.case")
    if (kind === "agent_file_outside") return language.t("orchestra.agents.error.outside")
    if (kind === "agent_file_unparseable")
      return language.t("orchestra.agents.error.invalid", { path: relative(state.file?.path ?? "") })
    // A fallback: configuration cannot hide Maestro, so the editor never sends a disabled or demoted Maestro file.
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
  const commit = (name: string, input: AgentFileInput, removing = false) => {
    // The roster refresh after the write can rewrite this agent in place (an agent can lose its id there), so what the
    // page needs to restore it is read before the write.
    const removed = removing && props.agent ? { id: agentKey(props.agent), name: props.agent.name } : undefined
    setState({ saving: true, error: "", discarding: false })
    props
      .save(name, input)
      .then(() => {
        if (removed && life.open) props.onRemoved?.(removed)
        complete()
      })
      .catch((error: unknown) => {
        console.error("Could not save agent configuration", error)
        setState({ saving: false, discarding: !!life.proceed, error: saveFailure(error) })
      })
  }
  const create = () => {
    const name = draft.name.trim()
    setState({ saving: true, error: "", discarding: false })
    props
      .load(name)
      .then((file) => {
        if (file.invalid) {
          setState({
            saving: false,
            error: language.t("orchestra.agents.error.invalid", { path: relative(file.path) }),
          })
          return
        }
        if (file.exists) {
          if (file.disable) {
            setState({ saving: false, phase: "restore", file })
            return
          }
          setState({ saving: false, error: language.t("orchestra.agents.error.duplicate") })
          return
        }
        // The empty revision is a create-only precondition, including if another client writes after this read.
        commit(name, { ...agentFileInput(draft, undefined, undefined), revision: "" })
      })
      .catch((error: unknown) => {
        console.error("Could not inspect agent configuration before creation", error)
        setState({ saving: false, discarding: !!life.proceed, error: saveFailure(error) })
      })
  }
  const load = () => {
    const agent = props.agent
    if (!agent) return
    setState({ phase: "loading", loadError: "" })
    props
      // Agent files are keyed by the stable id; the display name is configurable.
      .load(agentKey(agent))
      .then((file) => {
        setDraft(agentDraft(agent, file))
        setState({ phase: "edit", file, baseline: JSON.stringify(agentDraft(agent, file)) })
      })
      .catch((error: unknown) => {
        console.error("Could not load agent configuration", error)
        setState({ phase: "edit", loadError: agentUnavailable(error) ? "unsupported" : "failed" })
      })
  }

  onMount(() => {
    life.element?.showModal()
    props.onLeaveGuard?.(leave)
    load()
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty() && !state.saving) return
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", beforeUnload)
    onCleanup(() => window.removeEventListener("beforeunload", beforeUnload))
  })

  const title = () => {
    if (state.phase === "restore") return language.t("orchestra.agents.restoreTitle", { name: draft.name })
    if (state.phase === "confirm") return language.t("orchestra.agents.removeTitle", { name: draft.name })
    if (!props.agent) return language.t("orchestra.agents.dialog.create")
    return language.t("orchestra.agents.dialog.configure", { name: props.agent.name })
  }
  // A new agent inherits only profile rules this page cannot see, so it names no value.
  const customLabel = (tool: string) => {
    const value = state.file?.permission?.[tool]
    return typeof value === "string"
      ? language.t("orchestra.agents.choice.overridden", { action: language.t(`orchestra.agents.action.${value}`) })
      : language.t("orchestra.agents.choice.custom")
  }
  const inheritLabel = (tool: (typeof PERMISSION_TOOLS)[number]) => {
    const action =
      props.agent && inheritedAction(props.agent.permission, tool, state.file?.permission?.[tool], state.file?.path)
    if (!action) return language.t("orchestra.agents.choice.inherit")
    return language.t("orchestra.agents.choice.inheritValue", { action })
  }
  const avatarPreview = () =>
    avatarUrl(props.agent ? agentAvatar({ ...props.agent, avatar: draft.avatar }) : draft.avatar)
  const upload = (file: File | undefined) => {
    if (!file) return
    avatarFromFile(file).then((avatar) => {
      if (!avatar) return setState("error", language.t("orchestra.agents.avatar.error"))
      setState("error", "")
      setDraft("avatar", avatar)
    })
  }
  const knownModel = () => props.models.flatMap((group) => group.models).find((model) => model.value === draft.model)
  const modelsReady = () => !props.modelsStatus || props.modelsStatus === "success"
  const modelIssue = () =>
    modelsReady() && draft.model && (knownModel()?.unavailable ?? (!knownModel() ? "unavailable" : undefined))

  return (
    <dialog
      ref={(element) => (life.element = element)}
      class="mx-dialog agents-dialog"
      aria-labelledby="agents-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      // A Kobalte layer behind this modal (a navigation tooltip still open or animating out) takes Escape on the
      // document and cancels the native close. The modal is the top layer, so it takes Escape first.
      on:keydown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return
        event.preventDefault()
        dismiss()
      }}
      {...backdropDismiss(dismiss)}
    >
      <form
        autocomplete="off"
        aria-busy={state.saving}
        onSubmit={(event) => {
          event.preventDefault()
          if (state.saving || readOnly() || state.phase === "loading") return
          if (state.phase === "restore") {
            if (!state.file) return
            return commit(draft.name.trim(), restoreInput(state.file))
          }
          if (state.phase === "confirm") {
            if (!configurableAgent(props.agent)) return
            return commit(agentFileTarget(draft, props.agent), removeInput(state.file), true)
          }
          const problem = draftError(draft, props.agents.map(agentKey), !props.agent)
          if (problem) return setState("error", language.t(`orchestra.agents.error.${problem}`))
          if (!props.agent) return create()
          commit(agentFileTarget(draft, props.agent), agentFileInput(draft, state.file, props.agent))
        }}
      >
        <header class="mx-dialog-head">
          <div>
            <span class="agents-dialog-kicker">{language.t("orchestra.agents.directory")}</span>
            <h2 id="agents-dialog-title"><bdi>{title()}</bdi></h2>
          </div>
          <button
            type="button"
            class="mx-link agents-close"
            aria-label={language.t("orchestra.agents.dialog.close")}
            disabled={state.saving}
            onClick={dismiss}
          >
            <svg class="agents-ic" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
          <p>
            {state.phase === "confirm"
              ? language.t("orchestra.agents.removeDetail")
              : language.t("orchestra.agents.dialog.subtitle")}
          </p>
        </header>
        <div class="mx-dialog-body">
          <p class="mx-error" role="alert" dir="auto" hidden={!notice()}>
            {notice()}
          </p>
          <Show when={state.discarding}>
            <p class="mx-note" role="alert">{language.t("orchestra.agents.leaveNote")}</p>
          </Show>
          <Show when={state.loadError === "failed"}>
            <p class="agents-retry">
              <button type="button" class="mx-btn" onClick={load}>
                {language.t("orchestra.agents.retry")}
              </button>
            </p>
          </Show>
          <Show
            when={state.phase !== "loading"}
            fallback={<p class="mx-note" role="status">{language.t("orchestra.agents.loadingFile")}</p>}
          >
            <Show
              when={state.phase === "edit"}
              fallback={
                <p class="mx-note">
                  {state.phase === "restore"
                    ? language.t("orchestra.agents.restoreNote", { path: relative(state.file?.path ?? "") })
                    : language.t("orchestra.agents.removeNote", {
                        name: draft.name,
                        path: relative(state.file?.path ?? ""),
                      })}
                </p>
              }
            >
              <fieldset class="agents-fieldset" disabled={readOnly() || state.saving}>
                <h3 class="mx-section">{language.t("orchestra.agents.settingsTitle")}</h3>
                <div class="mx-fields">
                  <label class="mx-field">
                    <span id="agents-dialog-field-name">{language.t("orchestra.agents.field.name")}</span>
                    <input
                      name="name"
                      required
                      aria-labelledby="agents-dialog-field-name"
                      readOnly={!!props.agent}
                      dir="auto"
                      value={draft.name}
                      onInput={(event) => setDraft("name", event.currentTarget.value)}
                    />
                  </label>
                  <label class="mx-field">
                    <span id="agents-dialog-field-mode">{language.t("orchestra.agents.mode")}</span>
                    <select
                      name="mode"
                      aria-labelledby="agents-dialog-field-mode"
                      aria-describedby={!configurableAgent(props.agent) ? "agents-dialog-maestro-note" : undefined}
                      disabled={!configurableAgent(props.agent)}
                      onChange={(event) => setDraft("mode", AGENT_MODES[event.currentTarget.selectedIndex])}
                    >
                      <For each={AGENT_MODES}>
                        {(mode) => (
                          <option value={mode} selected={draft.mode === mode}>
                            {language.t(`orchestra.agents.mode.${mode}`)}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                </div>
                <Show when={!configurableAgent(props.agent)}>
                  <p id="agents-dialog-maestro-note" class="mx-note">
                    {language.t(maestro ? "orchestra.agents.maestroLocked" : "orchestra.agents.nativeLocked")}
                  </p>
                </Show>
                <label class="mx-field">
                  <span id="agents-dialog-field-description">{language.t("orchestra.agents.field.description")}</span>
                  <input
                    name="description"
                    required
                    aria-labelledby="agents-dialog-field-description"
                    value={draft.description}
                    dir="auto"
                    onInput={(event) => setDraft("description", event.currentTarget.value)}
                  />
                </label>
                <div class="mx-fields">
                  <label class="mx-field">
                    <span id="agents-dialog-field-model">{language.t("orchestra.agents.model")}</span>
                    <select
                      name="model"
                      aria-labelledby="agents-dialog-field-model"
                      aria-describedby={modelIssue() ? "agents-dialog-model-issue" : undefined}
                      onChange={(event) => setDraft("model", event.currentTarget.value)}
                    >
                      <option value="" selected={draft.model === ""}>
                        {language.t("orchestra.agents.choice.inherit")}
                      </option>
                      <Show when={draft.model && !knownModel()}>
                        <option value={draft.model} selected disabled>
                          {modelsReady()
                            ? language.t("orchestra.agents.model.unavailable", { model: draft.model })
                            : draft.model}
                        </option>
                      </Show>
                      <For each={props.models}>
                        {(group) => (
                          <optgroup label={group.name}>
                            <For each={group.models}>
                              {(model) => (
                                <option
                                  value={model.value}
                                  selected={draft.model === model.value}
                                  disabled={!modelsReady() || !!model.unavailable}
                                >
                                  {model.unavailable
                                    ? language.t(`orchestra.agents.model.${model.unavailable}`, { model: model.label })
                                    : model.label}
                                </option>
                              )}
                            </For>
                          </optgroup>
                        )}
                      </For>
                    </select>
                    <Show when={!modelsReady() || props.models.every((group) => group.models.length === 0)}>
                      <span class="mx-note" role={props.modelsStatus === "error" ? "alert" : "status"}>
                        {language.t(
                          props.modelsStatus === "pending"
                            ? "orchestra.agents.models.loading"
                            : props.modelsStatus === "error"
                              ? "orchestra.agents.models.error"
                              : "orchestra.agents.models.empty",
                        )}
                      </span>
                      <Show when={props.modelsStatus === "error" && props.onRetryModels}>
                        <button type="button" class="mx-btn" onClick={() => props.onRetryModels?.()}>
                          {language.t("orchestra.agents.retry")}
                        </button>
                      </Show>
                    </Show>
                    <Show when={modelIssue()}>
                      {(issue) => (
                        <span id="agents-dialog-model-issue" class="mx-note" role="status">
                          {language.t(`orchestra.agents.model.${issue()}`, { model: draft.model })}
                        </span>
                      )}
                    </Show>
                  </label>
                  <label class="mx-field">
                    <span id="agents-dialog-field-steps">{language.t("orchestra.agents.steps")}</span>
                    <input
                      name="steps"
                      type="number"
                      aria-labelledby="agents-dialog-field-steps"
                      placeholder={language.t("orchestra.agents.field.stepsPlaceholder")}
                      value={draft.steps}
                      onInput={(event) => setDraft("steps", event.currentTarget.value)}
                    />
                  </label>
                </div>
                <label class="mx-field">
                  <span id="agents-dialog-field-system">{language.t("orchestra.agents.field.system")}</span>
                  <textarea
                    name="system"
                    dir="auto"
                    spellcheck={false}
                    aria-labelledby="agents-dialog-field-system"
                    value={draft.system}
                    onInput={(event) => setDraft("system", event.currentTarget.value)}
                  />
                </label>
                <details class="agents-avatar-library agents-dialog-appearance">
                  <summary>
                    {language.t("orchestra.agents.avatar.choose")}
                    <AgentIcon name="chevron" />
                  </summary>
                  <div class="mx-field agents-avatar" role="group" aria-labelledby="agents-dialog-field-avatar">
                    <span id="agents-dialog-field-avatar">{language.t("orchestra.agents.field.avatar")}</span>
                    <div class="agents-avatar-current">
                      <Show
                        when={avatarPreview()}
                        fallback={
                          <span class="mx-mark agents-avatar-image">
                            <svg class="agents-ic" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m8 1 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" />
                            </svg>
                          </span>
                        }
                      >
                        {(url) => <img class="agents-avatar-image" src={url()} alt="" />}
                      </Show>
                      <label class="mx-btn agents-avatar-upload">
                        {language.t("orchestra.agents.avatar.upload")}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(event) => {
                            upload(event.currentTarget.files?.[0])
                            event.currentTarget.value = ""
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        class="mx-btn"
                        disabled={draft.avatar === ""}
                        onClick={() => setDraft("avatar", "")}
                      >
                        {language.t("orchestra.agents.avatar.none")}
                      </button>
                    </div>
                    <div
                      class="agents-avatars"
                      role="radiogroup"
                      aria-label={language.t("orchestra.agents.avatar.library")}
                    >
                      <For each={AVATAR_LIBRARY}>
                        {(item, index) => (
                          <label class="agents-avatar-pick">
                            <input
                              type="radio"
                              name="avatar"
                              value={item.value}
                              checked={draft.avatar === item.value}
                              onChange={() => setDraft("avatar", item.value)}
                            />
                            <img
                              src={item.url}
                              alt={language.t("orchestra.agents.avatar.option", { index: index() + 1 })}
                              loading="lazy"
                            />
                          </label>
                        )}
                      </For>
                    </div>
                  </div>
                </details>
                <h3 class="mx-section">{language.t("orchestra.agents.toolPermissions")}</h3>
                <Show
                  when={editablePermissions(props.agent)}
                  fallback={<Show when={props.agent}>{(agent) => <AgentResolvedPermissions agent={agent()} />}</Show>}
                >
                  <p class="mx-note">{language.t("orchestra.agents.toolPermissionsNote")}</p>
                  <div class="mx-table">
                    <For each={PERMISSION_TOOLS}>
                      {(tool) => (
                        <div class="mx-row">
                          <div class="mx-grow">
                            <strong id={`agents-dialog-tool-${tool}`}>
                              {language.t(`orchestra.agents.tool.${tool}`)}
                            </strong>
                          </div>
                          <select
                            name={`perm-${tool}`}
                            class="mx-search"
                            aria-labelledby={`agents-dialog-tool-${tool}`}
                            onChange={(event) =>
                              setDraft("permission", tool, event.currentTarget.value as PermissionChoice)
                            }
                          >
                            <option value="inherit" selected={draft.permission[tool] === "inherit"}>
                              {inheritLabel(tool)}
                            </option>
                            <Show when={permissionChoice(state.file?.permission, tool, state.file?.path) === "custom"}>
                              <option value="custom" selected={draft.permission[tool] === "custom"}>
                                {customLabel(tool)}
                              </option>
                            </Show>
                            <For each={["allow", "ask", "deny"] as const}>
                              {(action) => (
                                <option value={action} selected={draft.permission[tool] === action}>
                                  {language.t(`orchestra.agents.action.${action}`)}
                                </option>
                              )}
                            </For>
                          </select>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </fieldset>
              <Show when={props.agent && !readOnly() && configurableAgent(props.agent)}>
                <p class="mx-note">
                  <button
                    type="button"
                    class="mx-btn"
                    disabled={state.saving}
                    onClick={() => setState({ phase: "confirm", error: "" })}
                  >
                    {language.t("orchestra.agents.remove")}
                  </button>
                </p>
              </Show>
            </Show>
          </Show>
        </div>
        <footer class="mx-dialog-foot">
          <button
            id="agents-dialog-keep-editing"
            type="button"
            class="mx-btn"
            disabled={state.saving}
            onClick={() => {
              if (state.discarding) {
                life.proceed = undefined
                setState("discarding", false)
                return
              }
              if (state.phase === "restore") return setState({ phase: "edit", file: undefined, error: "" })
              dismiss()
            }}
          >
            {language.t(
              state.discarding
                ? "orchestra.agents.keepEditing"
                : state.phase === "restore"
                  ? "orchestra.agents.restoreAnotherName"
                  : "orchestra.agents.cancel",
            )}
          </button>
          <Show when={state.discarding}>
            <button type="button" class="mx-btn" disabled={state.saving} onClick={complete}>
              {language.t("orchestra.agents.discard")}
            </button>
          </Show>
          <button
            class="mx-btn primary"
            type="submit"
            disabled={state.saving || readOnly() || state.phase === "loading"}
          >
            {language.t(
              state.saving
                ? "orchestra.agents.saving"
                : state.phase === "restore"
                  ? "orchestra.agents.restore"
                  : state.phase === "confirm"
                    ? "orchestra.agents.confirm"
                    : "orchestra.agents.save",
            )}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
