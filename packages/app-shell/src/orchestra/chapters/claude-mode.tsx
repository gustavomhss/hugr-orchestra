import { useLocation, useNavigate } from "@solidjs/router"
import { createEffect, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { type ClaudeModeIntent, setMaestroEngine } from "@/orchestra/claude-mode-entry"
import { showToast } from "@/utils/toast"
import {
  type ClaudeAccount, type HostInventory, type HostLoginAttempt,
  hostChoices, mayChooseHost, readAccount, readHostInventory,
  registeredHosts, canSignInHost, hostSignedIn, startHostSignIn, submitHostSignIn, browserAttempt,
  type HostProviders,
} from "./claude-mode-account"
import { errorMessage } from "./providers-data"

const POLL_MS = 2500

// Plugin Mode: discover registered harnesses and use their official sign-in. The fallback browser URL is opened
// only at the owner's request; the adapter owns authentication and the status observation confirms completion.
export function ClaudeModeSection(props: { directory?: string }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const sync = useServerSync()
  const navigate = useNavigate()
  // Set when Claude mode was chosen while signed out: the engine switches only once sign-in succeeds.
  const intent = useLocation().state as ClaudeModeIntent | undefined
  let switched = false
  const [state, setState] = createStore({
    // A pending choice shows only while its write is in flight, like the route select.
    engine: undefined as string | undefined,
    inventory: undefined as HostInventory | undefined,
    account: undefined as ClaudeAccount | undefined,
    loaded: false,
    // The status call failed: unknown, not signed out.
    checkFailed: false,
    signing: undefined as string | undefined,
    attempt: undefined as HostLoginAttempt | undefined,
    code: "",
    sending: false,
    error: undefined as string | undefined,
    notice: undefined as string | undefined,
  })
  const engine = () => state.engine ?? sync().data.config.agent?.maestro?.engine ?? "orchestra"
  const providers = () => sdk().orchestra.providers
  const choices = () => hostChoices(state.inventory, engine(), state.account?.signedIn)
  const claude = () => {
    const inventory = state.inventory
    if (inventory?.kind !== "known") return
    const host = inventory.hosts.find((host) => host.id === "claude-code")
    return host?.registration === "registered" ? host : undefined
  }
  const showClaude = () => state.inventory?.kind === "legacy" || claude() !== undefined
  const otherHosts = () => registeredHosts(state.inventory).filter((host) => host.id !== "claude-code")
  const canLogin = (id: string) => canSignInHost(state.inventory, id)
  const signedIn = () => hostSignedIn(state.inventory, "claude-code", state.account?.signedIn)
  let refreshEpoch = 0
  let scopeEpoch = 0
  let actionEpoch = 0
  let mounted = false
  let attemptClient: HostProviders | undefined
  const clearSignIn = () => {
    actionEpoch++
    attemptClient = undefined
    setState({ signing: undefined, attempt: undefined, code: "", sending: false, error: undefined, notice: undefined })
  }
  // Release only this screen's exact managed attempt, using its original client and Location.
  // A dropped response is not a cancellation receipt; the server's bounded owner remains authoritative.
  const releaseSignIn = () => {
    const attempt = state.attempt
    const client = attemptClient
    if (attempt?.attemptID && client) void browserAttempt(client, attempt, "cancel")
    clearSignIn()
  }
  onCleanup(() => { refreshEpoch++; scopeEpoch++; releaseSignIn() })
  // Sign-in failures arrive as `{ name, data: { message } }`; the message is Claude Code's own stderr.
  const failed = (error: unknown) =>
    language.t("orchestra.providers.claudeMode.failed", {
      message: errorMessage(error, language.t("common.requestFailed")),
    })

  const refresh = async () => {
    const epoch = ++refreshEpoch
    const client = providers()
    const inventory = await readHostInventory(client, props.directory)
    if (epoch !== refreshEpoch) return
    const observed = inventory.kind === "known" ? inventory.hosts.find((host) => host.id === "claude-code") : undefined
    // The legacy endpoint supplies display metadata, not authority to override a fresh unknown observation.
    const result = inventory.kind === "legacy" || (observed?.registration === "registered" && observed.account.authentication === "signed-in")
      ? await readAccount(client) : undefined
    if (epoch !== refreshEpoch) return
    setState({ inventory, loaded: true, account: result,
      checkFailed: inventory.kind === "unavailable" || (inventory.kind === "legacy" && !result) ||
        (observed?.registration === "registered" && observed.account.authentication === "unknown"),
    })
    const signing = state.signing
    if (signing && state.attempt && !state.attempt.attemptID &&
        hostSignedIn(inventory, signing, result?.signedIn)) clearSignIn()
    if (!mayChooseHost(inventory, "claude-code", result?.signedIn)) return
    // The legacy entrypoint requests Claude specifically. Do not overwrite another manual choice or a changed Location.
    if (!intent?.engine || switched || state.engine !== undefined || (signing && signing !== "claude-code")) return
    switched = true
    const scope = scopeEpoch
    setState("engine", "claude-code")
    await setMaestroEngine(sync(), "claude-code")
      .then(() => {
        if (scope === scopeEpoch && intent.returnTo) navigate(intent.returnTo)
      })
      .catch((error: unknown) => {
        if (scope !== scopeEpoch) return
        switched = false
        showToast({ title: language.t("common.requestFailed"), description: errorMessage(error, language.t("common.requestFailed")) })
      })
      .finally(() => { if (scope === scopeEpoch) setState("engine", undefined) })
  }
  createEffect(on(() => [sdk(), props.directory] as const, () => {
    if (mounted) switched = true
    mounted = true
    scopeEpoch++
    refreshEpoch++
    releaseSignIn()
    setState({ inventory: undefined, loaded: false, account: undefined, checkFailed: false, engine: undefined })
    void refresh()
  }))
  // The independent account observation controls engine availability, never the authorization receipt.
  createEffect(() => {
    if (!state.signing) return
    const timer = setInterval(() => void refresh(), POLL_MS)
    onCleanup(() => clearInterval(timer))
  })

  const finishBrowser = (status: "completed" | "failed" | "cancelled" | "expired" | null) => {
    clearSignIn()
    const key = status === "completed" ? "completed" : status === "cancelled" ? "cancelled"
      : status === "expired" ? "expired" : status === "failed" ? "failed" : "missing"
    const message = language.t(`orchestra.providers.claudeMode.browserOnly.${key}`)
    if (status === "completed" || status === "cancelled") setState("notice", message)
    else setState("error", message)
    void refresh()
  }
  createEffect(() => {
    const attempt = state.attempt
    const client = attemptClient
    if (!attempt?.attemptID || !client) return
    let polling = false
    const poll = async () => {
      if (polling || state.sending || state.attempt?.attemptID !== attempt.attemptID) return
      polling = true
      const epoch = actionEpoch
      try {
        const result = await browserAttempt(client, attempt, "status")
        if (epoch !== actionEpoch) return
        if ("error" in result) {
          setState("error", language.t("orchestra.providers.claudeMode.browserOnly.statusUnknown"))
          return
        }
        if (result.status === "pending") {
          setState("error", undefined)
          return
        }
        finishBrowser(result.status)
      } finally {
        polling = false
      }
    }
    void poll()
    const timer = setInterval(() => void poll(), POLL_MS)
    onCleanup(() => clearInterval(timer))
  })

  const chooseEngine = async (value: string) => {
    if (state.engine !== undefined || !mayChooseHost(state.inventory, value, state.account?.signedIn)) return
    switched = true
    const scope = scopeEpoch
    setState("engine", value)
    await setMaestroEngine(sync(), value)
      .catch((error: unknown) => {
        if (scope !== scopeEpoch) return
        showToast({
          title: language.t("common.requestFailed"),
          description: errorMessage(error, language.t("common.requestFailed")),
        })
      })
      .finally(() => { if (scope === scopeEpoch) setState("engine", undefined) })
  }

  const signIn = async (id: string) => {
    if (state.signing || !canLogin(id)) return
    if (id !== "claude-code") switched = true
    const epoch = ++actionEpoch
    const client = providers()
    setState({ signing: id, attempt: undefined, code: "", sending: false, error: undefined, notice: undefined })
    const result = await startHostSignIn(client, state.inventory, id, props.directory)
    if (epoch !== actionEpoch) {
      if ("attempt" in result && result.attempt.attemptID) void browserAttempt(client, result.attempt, "cancel")
      return
    }
    if ("attempt" in result) {
      attemptClient = client
      return setState("attempt", result.attempt)
    }
    clearSignIn()
    setState("error", failed(result.error))
  }
  const cancel = async () => {
    const attempt = state.attempt
    const client = attemptClient
    if (attempt?.kind === "browser-code") { clearSignIn(); return }
    if (!attempt?.attemptID || !client || state.sending) return
    const epoch = ++actionEpoch
    setState({ sending: true, error: undefined })
    const result = await browserAttempt(client, attempt, "cancel")
    if (epoch !== actionEpoch) return
    setState("sending", false)
    if ("error" in result || result.status === "pending") {
      setState("error", language.t("orchestra.providers.claudeMode.browserOnly.cancelUnknown"))
      return
    }
    finishBrowser(result.status)
  }
  const submit = async () => {
    const attempt = state.attempt
    const code = state.code.trim()
    if (attempt?.kind !== "browser-code" || state.signing !== attempt.engine || !code || state.sending) return
    const epoch = actionEpoch
    setState({ sending: true, error: undefined })
    const result = await submitHostSignIn(providers(), attempt, code)
    if (epoch !== actionEpoch) return
    setState("sending", false)
    if ("error" in result) return setState("error", failed(result.error))
    setState("code", "")
    void refresh()
  }

  const account = () => {
    const value = state.account
    if (!value?.email) return language.t("orchestra.providers.claudeMode.signedInAnonymous")
    if (!value.subscription) return language.t("orchestra.providers.claudeMode.signedIn", { email: value.email })
    return language.t("orchestra.providers.claudeMode.signedInPlan", {
      email: value.email,
      subscription: value.subscription,
    })
  }

  return (
    <section class="providers-claude" aria-labelledby="orchestra-providers-claude-mode" data-providers-claude-mode>
      <h3 class="mx-section" id="orchestra-providers-claude-mode">
        {language.t("orchestra.providers.claudeMode")}
      </h3>
      <p id="orchestra-providers-claude-mode-description" class="mx-note providers-claude-description">
        {language.t("orchestra.providers.claudeMode.description")}
      </p>
      <div class="mx-table">
        <div class="mx-row" aria-busy={state.engine !== undefined}>
          <div class="mx-grow">
            <strong>{language.t("orchestra.providers.claudeMode.engine")}</strong>
          </div>
          <label class="mx-field providers-claude-engine">
            <select
              data-providers-claude-engine
              aria-label={language.t("orchestra.providers.claudeMode.engine")}
              disabled={state.engine !== undefined}
              aria-describedby="orchestra-providers-claude-mode-description"
              onChange={(event) => void chooseEngine(event.currentTarget.value)}
            >
              {/* Selection lives on the options: a select value set before its option exists is lost. */}
              <option value="orchestra" selected={engine() === "orchestra"}>
                {language.t("orchestra.providers.claudeMode.engine.orchestra")}
              </option>
              <For each={choices()}>
                {(choice) => (
                  <option value={choice.id} selected={engine() === choice.id} disabled={choice.reason !== undefined && !choice.canAttemptSetup}>
                    {choice.id === "claude-code"
                      ? language.t("orchestra.providers.claudeMode.engine.claudeCode")
                      : language.t("orchestra.providers.claudeMode.engine.host", { host: choice.id })}
                    {choice.reason ? ` — ${language.t(`orchestra.providers.claudeMode.host.${choice.reason}`)}` : ""}
                  </option>
                )}
              </For>
            </select>
          </label>
        </div>
        <Show when={state.inventory?.kind === "unavailable" || (state.inventory?.kind === "known" && state.inventory.hosts.length === 0)}>
          <div class="mx-row">
            <p class="mx-note">{language.t(state.inventory?.kind === "unavailable"
              ? "orchestra.providers.claudeMode.host.discoveryFailed" : "orchestra.providers.claudeMode.host.empty")}</p>
            <button type="button" class="mx-btn" onClick={() => void refresh()}>{language.t("orchestra.providers.retry")}</button>
          </div>
        </Show>
        <Show when={showClaude()}>
        <div class="mx-row" data-providers-claude-account aria-busy={!state.loaded}>
          <div class="mx-grow">
            <strong>{language.t("orchestra.providers.claudeMode.account")}</strong>
            <small dir="auto" aria-live={state.signing === "claude-code" ? "off" : "polite"}>
              {signedIn()
                ? account()
                : language.t(
                    state.checkFailed
                      ? "orchestra.providers.claudeMode.checkFailed"
                      : state.loaded
                        ? "orchestra.providers.claudeMode.notConnected"
                        : "orchestra.providers.claudeMode.checking",
                  )}
            </small>
            <Show when={state.signing === "claude-code"}>
              <small role="status">{language.t("orchestra.providers.claudeMode.waiting")}</small>
            </Show>
          </div>
          <Show when={state.checkFailed}>
            <button type="button" class="mx-btn" onClick={() => void refresh()}>
              {language.t("orchestra.providers.retry")}
            </button>
          </Show>
          <Show when={state.loaded && !signedIn() && !state.signing && canLogin("claude-code")}>
            <button type="button" class="mx-btn primary" onClick={() => void signIn("claude-code")}>
              {language.t("orchestra.providers.claudeMode.signIn")}
            </button>
          </Show>
        </div>
        </Show>
        <For each={otherHosts()}>
          {(host) => (
            <div class="mx-row" data-providers-host-account={host.id}>
              <div class="mx-grow">
                <strong>{language.t("orchestra.providers.claudeMode.host.account", { host: host.id })}</strong>
                <small dir="auto" aria-live="polite">
                  {host.account.authentication === "signed-in" ? language.t("orchestra.providers.claudeMode.signedInAnonymous")
                    : language.t(host.account.installation === "uninstalled" ? "orchestra.providers.claudeMode.host.uninstalled"
                      : host.account.authentication === "unknown" ? "orchestra.providers.claudeMode.host.unknown"
                      : host.account.authentication === "not-applicable" ? "orchestra.providers.claudeMode.host.noAccount"
                      : "orchestra.providers.claudeMode.host.signedOut")}
                </small>
                <Show when={state.signing === host.id}>
                  <small role="status">{language.t("orchestra.providers.claudeMode.waiting")}</small>
                </Show>
              </div>
              <Show when={!state.signing && canLogin(host.id)}>
                <button type="button" class="mx-btn primary" onClick={() => void signIn(host.id)}>
                  {language.t("orchestra.providers.claudeMode.host.signIn", { host: host.id })}
                </button>
              </Show>
            </div>
          )}
        </For>
        <Show when={state.signing}>
          <form
            class="mx-row providers-claude-signin"
            data-providers-host-signin={state.signing}
            aria-busy={state.sending || !state.attempt}
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <div class="mx-grow">
              <Show when={state.attempt?.url}>
                {(url) => (
                  <button type="button" class="mx-link" onClick={() => platform.openExternal(url())}>
                    {language.t(state.attempt?.kind === "browser-only"
                      ? "orchestra.providers.claudeMode.browserOnly.open"
                      : "orchestra.providers.claudeMode.fallback")}
                  </button>
                )}
              </Show>
              <Show when={state.attempt?.kind === "browser-code"}>
                <label class="mx-field">
                  <span>{language.t("orchestra.providers.claudeMode.code")}</span>
                  <input
                    autocomplete="off"
                    dir="ltr"
                    spellcheck={false}
                    value={state.code}
                    disabled={state.sending}
                    onInput={(event) => setState("code", event.currentTarget.value)}
                  />
                </label>
              </Show>
              <Show when={state.attempt?.kind === "browser-only"}>
                <small>{language.t("orchestra.providers.claudeMode.browserOnly.instructions")}</small>
              </Show>
            </div>
            <Show when={state.attempt?.kind === "browser-code"}>
              <button type="submit" class="mx-btn primary" disabled={!state.code.trim() || state.sending}>
                {language.t("orchestra.providers.claudeMode.submit")}
              </button>
            </Show>
            <Show when={state.attempt?.kind === "browser-code" || (state.attempt?.attemptID && attemptClient?.executionHostLoginCancel)}>
              <button type="button" class="mx-btn" disabled={state.attempt?.kind === "browser-only" && state.sending} onClick={() => void cancel()}>
                {language.t("common.cancel")}
              </button>
            </Show>
          </form>
        </Show>
        <Show when={state.notice}>
          {(message) => (
            <div class="mx-row">
              <p class="mx-note mx-grow" role="status">{message()}</p>
              <button type="button" class="mx-btn" onClick={() => void refresh()}>{language.t("orchestra.providers.retry")}</button>
            </div>
          )}
        </Show>
        <Show when={state.error}>
          {(message) => (
            <div class="mx-row">
              <p class="mx-error providers-claude-error" role="alert" dir="auto">
                {message()}
              </p>
            </div>
          )}
        </Show>
      </div>
    </section>
  )
}

