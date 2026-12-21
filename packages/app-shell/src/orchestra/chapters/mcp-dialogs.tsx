import { createUniqueId, For, type JSX, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { backdropDismiss } from "./dialog-backdrop"
import { MxBadge } from "./kit"
import { mcpErrorDetail } from "./mcp-actions"
import { createMcpEditState, type McpEditSnapshot } from "./mcp-edit-state"
import {
  type McpCard,
  MCP_CONFIG_FILE,
  MICROSOFT_LEARN_PRESET,
  mcpConfig,
  mcpDraft,
  mcpNameValid,
  type McpServerConfig,
  mcpTransport,
  mcpUnchanged,
} from "./mcp-model"

// Native modal like the mock: top layer, Escape and backdrop close, focus returns to the opener.
function McpDialog(props: {
  title: string
  subtitle: string
  error?: string
  busy?: boolean
  save?: string
  // Receives the native close, so a finished write returns focus to the opener like Cancel does.
  onSubmit?: (close: () => void) => void
  onClose: () => void
  children: JSX.Element
}) {
  const language = useLanguage()
  const id = createUniqueId()
  let dialog!: HTMLDialogElement
  onMount(() => dialog.showModal())
  // A person closing the dialog never abandons a write in flight: a late failure would have no dialog to show it in.
  // A finished write still closes through the `close` handed to `onSubmit`.
  const dismiss = () => {
    if (!props.busy) dialog.close()
  }
  const backdrop = backdropDismiss(dismiss)

  // Unmounting an open dialog (another dialog replaced it) is not a user close.
  return (
    <dialog
      ref={dialog}
      class="mx-dialog orchestra-mcp-dialog"
      aria-labelledby={`${id}-title`}
      // A Kobalte layer behind this modal (a navigation tooltip still open or animating out) takes Escape on the
      // document and cancels the native close. The modal is the top layer, so it takes Escape first.
      on:keydown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return
        event.preventDefault()
        dismiss()
      }}
      onCancel={(event) => {
        if (props.busy) event.preventDefault()
      }}
      onClose={() => {
        if (dialog.isConnected) props.onClose()
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
    >
      <form
        autocomplete="off"
        aria-busy={props.busy}
        onSubmit={(event) => {
          event.preventDefault()
          if (!props.busy) props.onSubmit?.(() => dialog.close())
        }}
      >
        <header class="mx-dialog-head">
          <div>
            <h2 id={`${id}-title`}>{props.title}</h2>
            <p>{props.subtitle}</p>
          </div>
          <button
            type="button"
            class="mx-link"
            aria-label={language.t("orchestra.mcp.closeDialog")}
            disabled={props.busy}
            onClick={dismiss}
          >
            <svg class="orchestra-mcp-ic" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
        </header>
        <div class="mx-dialog-body">
          <Show when={props.error}>
            <p class="mx-error" role="alert">
              {props.error}
            </p>
          </Show>
          {props.children}
        </div>
        <footer class="mx-dialog-foot">
          <button type="button" class="mx-btn" disabled={props.busy} onClick={dismiss}>
            {language.t("orchestra.mcp.cancel")}
          </button>
          <Show when={props.save}>
            <button class="mx-btn primary" type="submit" disabled={props.busy}>
              {props.save}
            </button>
          </Show>
        </footer>
      </form>
    </dialog>
  )
}

const invalidFields = {
  url: "orchestra.mcp.invalidUrl",
  command: "orchestra.mcp.invalidCommand",
  environment: "orchestra.mcp.invalidEnvironment",
  headers: "orchestra.mcp.invalidHeaders",
} as const

type McpEditProps = {
  card?: McpCard
  names: readonly string[]
  // Sessions of this profile that a config write would stop (it restarts the profile's MCP servers).
  running: () => Promise<number>
  onSave: (name: string, config: McpServerConfig) => Promise<unknown>
  onRemove: () => void
  onClose: () => void
}

export function McpEditDialog(
  props: McpEditProps & {
    read: "loading" | "error" | "ready"
    retrying: boolean
    onRetry: () => void
    load: () => Promise<McpEditSnapshot>
  },
) {
  const language = useLanguage()
  // Initialize once after successful reads. Background refreshes must not replace an edited draft.
  const fresh = createMcpEditState(() => props.read, props.load)
  return (
    <Show
      when={fresh.ready()}
      fallback={
        <McpDialog
          title={
            props.card
              ? language.t("orchestra.mcp.configureTitle", { name: props.card.name })
              : language.t("orchestra.mcp.add")
          }
          subtitle={language.t("orchestra.mcp.editSubtitle")}
          onClose={props.onClose}
        >
          <p
            class={fresh.status() === "error" ? "mx-error" : "mx-note"}
            role={fresh.status() === "error" ? "alert" : "status"}
          >
            {language.t(fresh.status() === "error" ? "orchestra.mcp.configLoadFailed" : "orchestra.mcp.configLoading")}
          </p>
          <Show when={fresh.status() === "error"}>
            <button
              type="button"
              class="mx-btn"
              disabled={props.retrying}
              onClick={() => {
                props.onRetry()
                void fresh.retry()
              }}
            >
              {language.t("orchestra.mcp.retry")}
            </button>
          </Show>
        </McpDialog>
      }
    >
      <McpEditor
        {...props}
        card={
          props.card && {
            ...props.card,
            entry:
              fresh.state.snapshot?.entries && Object.hasOwn(fresh.state.snapshot.entries, props.card.name)
                ? fresh.state.snapshot.entries[props.card.name]
                : undefined,
          }
        }
      />
    </Show>
  )
}

function McpEditor(props: McpEditProps) {
  const language = useLanguage()
  const card = props.card
  const initial = mcpDraft(card?.entry)
  const [draft, setDraft] = createStore({
    name: card?.name ?? "",
    endpoint: initial ?? "",
    environment: "",
    headers: "",
    error: card && "error" in card.status ? language.t("orchestra.mcp.lastError", { detail: card.status.error }) : "",
    busy: false,
    // Sessions the owner was warned about; Save then reads "Save anyway" and writes without asking again.
    running: 0,
  })
  // The transport follows what was typed, so only the fields for it are shown.
  const transport = () => (draft.endpoint.trim() ? mcpTransport(draft.endpoint) : undefined)

  async function submit(close: () => void) {
    const name = draft.name.trim()
    if (!mcpNameValid(name)) return setDraft("error", language.t("orchestra.mcp.invalidName"))
    if (!card && props.names.includes(name)) return setDraft("error", language.t("orchestra.mcp.duplicate"))
    const result = mcpConfig(draft.endpoint, { environment: draft.environment, headers: draft.headers })
    if ("error" in result) return setDraft("error", language.t(invalidFields[result.error]))
    // Saving restarts every MCP server in the profile, so an unedited dialog writes nothing.
    if (card && mcpUnchanged(card.entry, result.config)) return close()
    setDraft({ busy: true, error: "" })
    await (draft.running ? Promise.resolve(0) : props.running())
      .then((running) => {
        if (running)
          return setDraft({
            busy: false,
            running,
            error: language.t(running === 1 ? "orchestra.mcp.saveRunningOne" : "orchestra.mcp.saveRunning", {
              count: running,
            }),
          })
        return props.onSave(name, result.config).then(close)
      })
      .catch((error: unknown) =>
        setDraft({
          busy: false,
          error: language.t("orchestra.mcp.actionError", {
            detail: mcpErrorDetail(error) ?? language.t("common.requestFailed"),
          }),
        }),
      )
  }

  return (
    <McpDialog
      title={card ? language.t("orchestra.mcp.configureTitle", { name: card.name }) : language.t("orchestra.mcp.add")}
      subtitle={language.t("orchestra.mcp.editSubtitle")}
      error={draft.error}
      busy={draft.busy}
      save={language.t(draft.running ? "orchestra.mcp.saveAnyway" : "orchestra.mcp.save")}
      onSubmit={(close) => void submit(close)}
      onClose={() => props.onClose()}
    >
      <Show when={!card && !props.names.includes(MICROSOFT_LEARN_PRESET.name) &&
        !draft.name && !draft.endpoint && !draft.environment && !draft.headers}>
        <button type="button" class="mx-btn" disabled={draft.busy}
          onClick={() => setDraft({ name: MICROSOFT_LEARN_PRESET.name, endpoint: MICROSOFT_LEARN_PRESET.endpoint, error: "" })}>
          {language.t("orchestra.mcp.presetMicrosoftLearn")}
        </button>
        <p class="mx-note orchestra-mcp-dialog-note">{language.t("orchestra.mcp.presetMicrosoftLearnHint")}</p>
      </Show>
      <label class="mx-field">
        <span>{language.t("orchestra.mcp.name")}</span>
        <input
          name="name"
          type="text"
          required
          readOnly={!!card}
          value={draft.name}
          onInput={(event) => setDraft("name", event.currentTarget.value)}
        />
      </label>
      <label class="mx-field">
        <span>{language.t("orchestra.mcp.endpoint")}</span>
        <input
          name="endpoint"
          type="text"
          required
          value={draft.endpoint}
          onInput={(event) => setDraft("endpoint", event.currentTarget.value)}
        />
      </label>
      <p class="mx-note orchestra-mcp-dialog-note" role="note">
        {language.t(
          transport() === "http"
            ? "orchestra.mcp.transportRemote"
            : transport() === "stdio"
              ? "orchestra.mcp.transportLocal"
              : "orchestra.mcp.transportHint",
        )}
      </p>
      <Show when={transport() === "stdio"}>
        <label class="mx-field">
          <span>{language.t("orchestra.mcp.environment")}</span>
          <textarea
            name="environment"
            rows={3}
            spellcheck={false}
            value={draft.environment}
            onInput={(event) => setDraft("environment", event.currentTarget.value)}
          />
        </label>
        <p class="mx-note orchestra-mcp-dialog-note" role="note">
          {language.t("orchestra.mcp.environmentHint")}
        </p>
      </Show>
      <Show when={transport() === "http"}>
        <label class="mx-field">
          <span>{language.t("orchestra.mcp.headers")}</span>
          <textarea
            name="headers"
            rows={3}
            spellcheck={false}
            value={draft.headers}
            onInput={(event) => setDraft("headers", event.currentTarget.value)}
          />
        </label>
        <p class="mx-note orchestra-mcp-dialog-note" role="note">
          {language.t("orchestra.mcp.headersHint")}
        </p>
      </Show>
      <p class="mx-note orchestra-mcp-dialog-note" role="note">
        {language.t("orchestra.mcp.credentialsHint", { file: MCP_CONFIG_FILE })}
      </p>
      <Show when={card && !initial}>
        <p class="mx-note orchestra-mcp-dialog-note" role="note">
          {language.t("orchestra.mcp.configOutside")}
        </p>
      </Show>
      <Show when={card}>
        <button type="button" class="mx-btn" onClick={() => props.onRemove()}>
          {language.t("orchestra.mcp.remove")}
        </button>
      </Show>
    </McpDialog>
  )
}

export function McpToolsDialog(props: {
  card: McpCard
  status: string
  read: "loading" | "error" | "ready"
  retrying: boolean
  onRetry: () => void
  onClose: () => void
}) {
  const language = useLanguage()
  return (
    <McpDialog
      title={language.t("orchestra.mcp.toolsTitle", { name: props.card.name })}
      subtitle={props.card.endpoint ?? ""}
      onClose={() => props.onClose()}
    >
      <Show
        when={props.read === "ready" && props.card.tools?.length}
        fallback={
          <div class="mx-empty" role={props.read === "error" ? "alert" : "status"}>
            {language.t(
              props.read === "loading"
                ? "orchestra.mcp.toolsLoading"
                : props.read === "error"
                  ? "orchestra.mcp.toolsLoadFailed"
                  : props.card.tools
                    ? "orchestra.mcp.toolsNone"
                    : "orchestra.mcp.toolsUnknown",
            )}
            <Show when={props.read === "error"}>
              <button type="button" class="mx-btn" disabled={props.retrying} onClick={props.onRetry}>
                {language.t("orchestra.mcp.retry")}
              </button>
            </Show>
          </div>
        }
      >
        <div class="mx-table mcp-tools-inventory" role="region" tabIndex={0} aria-label={language.t("orchestra.mcp.toolsTitle", { name: props.card.name })}>
          <For each={props.card.tools}>
            {(tool) => (
              <div class="mx-row">
                <div class="mx-grow">
                  <strong>
                    <bdi dir="ltr" title={tool}>{tool}</bdi>
                  </strong>
                  <small>{language.t("orchestra.mcp.toolAvailable")}</small>
                </div>
                <MxBadge>{props.status}</MxBadge>
              </div>
            )}
          </For>
        </div>
      </Show>
    </McpDialog>
  )
}

export function McpRemoveDialog(props: {
  name: string
  profile: string
  // Sessions of this profile that removing would stop (it restarts the profile's MCP servers).
  running: () => Promise<number>
  onConfirm: () => Promise<unknown>
  onClose: () => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({ busy: false, error: "", running: 0 })
  // Read up front so the warning is on screen before Confirm. If this read fails or is late, Confirm checks again.
  onMount(() => {
    void props.running().then(
      (running) => setState("running", running),
      () => undefined,
    )
  })
  return (
    <McpDialog
      title={language.t("orchestra.mcp.removeTitle")}
      subtitle={language.t("orchestra.mcp.removeSubtitle")}
      error={state.error}
      busy={state.busy}
      save={language.t("orchestra.mcp.confirm")}
      onSubmit={(close) => {
        setState({ busy: true, error: "" })
        void (state.running ? Promise.resolve(0) : props.running())
          .then((running) => {
            if (running) return setState({ busy: false, running })
            return props.onConfirm().then(close)
          })
          .catch((error: unknown) =>
            setState({
              busy: false,
              error: language.t("orchestra.mcp.actionError", {
                detail: mcpErrorDetail(error) ?? language.t("common.requestFailed"),
              }),
            }),
          )
      }}
      onClose={() => props.onClose()}
    >
      <Show when={state.running}>
        <p class="mx-error" role="alert">
          {language.t(state.running === 1 ? "orchestra.mcp.removeRunningOne" : "orchestra.mcp.removeRunning", {
            count: state.running,
          })}
        </p>
      </Show>
      <p class="mx-note">{language.t("orchestra.mcp.removeNote", { name: props.name, profile: props.profile })}</p>
    </McpDialog>
  )
}
