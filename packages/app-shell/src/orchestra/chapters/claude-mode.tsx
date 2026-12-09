import { useLocation, useNavigate } from "@solidjs/router"
import { createEffect, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { type ClaudeModeIntent, setMaestroEngine } from "@/orchestra/claude-mode-entry"
import { showToast } from "@/utils/toast"
import { type ClaudeAccount, type HostInventory, hostChoices, mayChooseHost, readAccount, readHostInventory, sendCode, startSignIn } from "./claude-mode-account"
import { errorMessage } from "./providers-data"

const POLL_MS = 2500

// Maestro on Claude Code: pick the engine and sign in to Claude from the app. Claude Code opens the browser itself
// when sign-in starts, so the returned URL is only the "Browser didn't open?" fallback and is never opened here.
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
    signing: false,
    url: undefined as string | undefined,
    code: "",
    sending: false,
    error: undefined as string | undefined,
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
  const canLogin = () => state.inventory?.kind === "legacy" ||
    (claude()?.login === "supported" && claude()?.account.installation !== "uninstalled")
  const signedIn = () => state.inventory?.kind === "legacy"
    ? state.account?.signedIn === true
    : claude()?.account.authentication === "signed-in"
  let refreshEpoch = 0
  onCleanup(() => { refreshEpoch++ })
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
    if (!signedIn()) return
    setState({ signing: false, url: undefined, code: "", error: undefined })
    if (!mayChooseHost(inventory, "claude-code", result?.signedIn)) return
    // Sign-in succeeded: now switch the engine, then send the person back to the task they came from.
    if (!intent?.engine || switched) return
    switched = true
    await setMaestroEngine(sync(), "claude-code")
      .then(() => {
        if (intent.returnTo) navigate(intent.returnTo)
      })
      .catch((error: unknown) => {
        switched = false
        showToast({ title: language.t("common.requestFailed"), description: errorMessage(error, language.t("common.requestFailed")) })
      })
  }
  createEffect(on(() => [sdk(), props.directory] as const, () => {
    setState({ inventory: undefined, loaded: false, account: undefined, checkFailed: false, signing: false, url: undefined, code: "", error: undefined })
    void refresh()
  }))
  // The CLI stores the login itself, so the status is the only signal that a browser or pasted-code sign-in finished.
  createEffect(() => {
    if (!state.signing) return
    const timer = setInterval(() => void refresh(), POLL_MS)
    onCleanup(() => clearInterval(timer))
  })

  const chooseEngine = async (value: string) => {
    if (!mayChooseHost(state.inventory, value, state.account?.signedIn)) return
    setState("engine", value)
    await setMaestroEngine(sync(), value)
      .then(() => { switched = true })
      .catch((error: unknown) =>
        showToast({
          title: language.t("common.requestFailed"),
          description: errorMessage(error, language.t("common.requestFailed")),
        }),
      )
      .finally(() => setState("engine", undefined))
  }

  const signIn = async () => {
    if (!canLogin()) return
    setState({ signing: true, url: undefined, code: "", error: undefined })
    const result = await startSignIn(providers())
    if ("url" in result) return setState("url", result.url)
    setState({ signing: false, error: failed(result.error) })
  }
  const cancel = () => setState({ signing: false, url: undefined, code: "", error: undefined })
  const submit = async () => {
    const code = state.code.trim()
    if (!code || state.sending) return
    setState({ sending: true, error: undefined })
    const result = await sendCode(providers(), code)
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
                  <option value={choice.id} selected={engine() === choice.id} disabled={choice.reason !== undefined}>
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
            <small dir="auto" aria-live={state.signing ? "off" : "polite"}>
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
            <Show when={state.signing}>
              <small role="status">{language.t("orchestra.providers.claudeMode.waiting")}</small>
            </Show>
          </div>
          <Show when={state.checkFailed}>
            <button type="button" class="mx-btn" onClick={() => void refresh()}>
              {language.t("orchestra.providers.retry")}
            </button>
          </Show>
          <Show when={state.loaded && !signedIn() && !state.signing && canLogin()}>
            <button type="button" class="mx-btn primary" onClick={() => void signIn()}>
              {language.t("orchestra.providers.claudeMode.signIn")}
            </button>
          </Show>
        </div>
        </Show>
        <Show when={state.signing && showClaude()}>
          <form
            class="mx-row providers-claude-signin"
            aria-busy={state.sending}
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <div class="mx-grow">
              <Show when={state.url}>
                {(url) => (
                  <button type="button" class="mx-link" onClick={() => platform.openExternal(url())}>
                    {language.t("orchestra.providers.claudeMode.fallback")}
                  </button>
                )}
              </Show>
              <label class="mx-field">
                <span>{language.t("orchestra.providers.claudeMode.code")}</span>
                <input
                  autocomplete="off"
                  dir="ltr"
                  spellcheck={false}
                  value={state.code}
                  onInput={(event) => setState("code", event.currentTarget.value)}
                />
              </label>
            </div>
            <button type="submit" class="mx-btn primary" disabled={!state.code.trim() || state.sending}>
              {language.t("orchestra.providers.claudeMode.submit")}
            </button>
            <button type="button" class="mx-btn" onClick={cancel}>
              {language.t("common.cancel")}
            </button>
          </form>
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
