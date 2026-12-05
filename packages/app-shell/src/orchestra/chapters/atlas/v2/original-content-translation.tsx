import { createEffect, createMemo, createUniqueId, For, onCleanup, Show, untrack } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { useModels } from "../../../../context/models"
import { useSDK } from "../../../../context/sdk"
import { DESKTOP_NATIVE_LOCALE_TAGS } from "../../../../i18n/desktop-native"
import { Btn } from "../kit/controls"
import {
  originalContentIdentity, OriginalContentTranslationError, translateOriginalContent,
  type OriginalContentSource, type OriginalContentTranslationResult,
} from "./original-content-translation-data"

export function OriginalContentTranslation(props: { content: OriginalContentSource }) {
  const language = useLanguage()
  const models = useModels()
  const sdk = useSDK()
  const headingID = createUniqueId()
  const noteID = createUniqueId()
  const elements = { generate: undefined as HTMLButtonElement | undefined }
  const [state, setState] = createStore({
    model: "", target: "", busy: false, cancelled: false, cleanup: false,
    error: "" as "" | "failed" | OriginalContentTranslationError["reason"],
    result: undefined as OriginalContentTranslationResult | undefined,
  })
  const lifetime = {
    generation: 0, active: true, controller: undefined as AbortController | undefined,
    cleanupAttempt: undefined as number | undefined,
  }
  const identity = createMemo(() => originalContentIdentity(props.content))
  const choices = createMemo(() => models.list().filter((model) =>
    models.visible({ providerID: model.provider.id, modelID: model.id }),
  ))
  const chosen = () => choices().find((model) => JSON.stringify([model.provider.id, model.id]) === state.model)
  const target = () => language.locales.find((locale) => locale === state.target)
  const invalidate = () => {
    lifetime.generation++
    lifetime.controller?.abort()
    lifetime.controller = undefined
  }
  createEffect(() => {
    identity()
    sdk().scope
    sdk().directory
    sdk().connectionEpoch?.()
    sdk().modelExecutionEpoch()
    sdk().transportCurrent?.()
    state.model
    state.target
    untrack(() => {
      invalidate()
      lifetime.cleanupAttempt = undefined
      setState({ busy: false, cancelled: false, error: "", cleanup: false, result: undefined })
    })
  })
  onCleanup(() => { lifetime.active = false; invalidate() })

  const generate = async () => {
    const selected = chosen()
    const locale = target()
    if (state.busy || !selected || !locale) return
    invalidate()
    const generation = lifetime.generation
    lifetime.cleanupAttempt = generation
    const capturedIdentity = identity()
    const captured = sdk()
    const controller = new AbortController()
    lifetime.controller = controller
    const current = () => lifetime.active && lifetime.generation === generation &&
      identity() === capturedIdentity && sdk().scope === captured.scope &&
      sdk().directory === captured.directory && (captured.transportCurrent?.() ?? true)
    setState({ busy: true, cancelled: false, error: "", cleanup: false, result: undefined })
    try {
      const result = await translateOriginalContent({
        client: captured.orchestra,
        content: { text: props.content.text, origin: { ...props.content.origin } },
        directory: captured.directory,
        model: { providerID: selected.provider.id, id: selected.id },
        target: { id: DESKTOP_NATIVE_LOCALE_TAGS[locale], name: language.label(locale) },
        signal: controller.signal,
        current,
        onCleanupError: () => {
          if (lifetime.active && lifetime.cleanupAttempt === generation && identity() === capturedIdentity &&
            sdk().scope === captured.scope && sdk().directory === captured.directory)
            setState("cleanup", true)
        },
      })
      if (current() && result) setState("result", result)
    } catch (error) {
      if (!current() || controller.signal.aborted) return
      console.error("Atlas original content translation failed", error)
      setState("error", error instanceof OriginalContentTranslationError ? error.reason : "failed")
    } finally {
      if (current()) setState("busy", false)
    }
  }
  const cancel = () => {
    invalidate()
    setState({ busy: false, cancelled: true, error: "", result: undefined })
    elements.generate?.focus()
  }
  const errorText = () => language.t(
    state.error === "tooLarge" ? "orchestra.atlas.knowledge.translationTooLarge" :
      state.error === "model" ? "orchestra.atlas.knowledge.translationModelUnavailable" :
        state.error === "content" ? "orchestra.atlas.knowledge.translationContentUnavailable" :
          state.error === "empty" ? "orchestra.atlas.knowledge.translationEmpty" :
            state.error === "session" ? "orchestra.atlas.knowledge.translationSessionUnavailable" :
              "orchestra.atlas.knowledge.translationFailed",
  )

  return (
    <section class="atk-translation" data-atlas-translation data-translation-state={state.busy ? "pending" : state.error ? "error" : state.result ? "ready" : state.cancelled ? "cancelled" : "idle"}
      aria-labelledby={headingID} aria-describedby={noteID}>
      <h3 id={headingID}>{language.t("orchestra.atlas.knowledge.translationTitle")}</h3>
      <p id={noteID}>{language.t("orchestra.atlas.knowledge.translationConsent")}</p>
      <p>{language.t("orchestra.atlas.knowledge.translationSessionNote")}</p>
      <div class="atk-translation-fields">
        <label class="atk-select">
          {language.t("orchestra.atlas.knowledge.translationModel")}
          <select value={state.model} disabled={state.busy} onChange={(event) => setState("model", event.currentTarget.value)}>
            <option value="">{language.t("orchestra.atlas.knowledge.translationChooseModel")}</option>
            <For each={choices()}>{(model) => (
              <option value={JSON.stringify([model.provider.id, model.id])}>{model.provider.name} / {model.name}</option>
            )}</For>
          </select>
        </label>
        <label class="atk-select">
          {language.t("orchestra.atlas.knowledge.translationTarget")}
          <select value={state.target} disabled={state.busy} onChange={(event) => setState("target", event.currentTarget.value)}>
            <option value="">{language.t("orchestra.atlas.knowledge.translationChooseLanguage")}</option>
            <For each={language.locales}>{(locale) => <option value={locale}>{language.label(locale)}</option>}</For>
          </select>
        </label>
      </div>
      <Show when={!choices().length}>
        <p role="status">{language.t("orchestra.atlas.knowledge.translationNoModels")}</p>
      </Show>
      <div class="atk-actions">
        <button ref={(element) => { elements.generate = element }} type="button" class="mx-btn primary"
          disabled={state.busy || !chosen() || !target()} onClick={() => void generate()}>
          {language.t(state.error || state.cancelled ? "orchestra.atlas.knowledge.translationRetry" : "orchestra.atlas.knowledge.translationGenerate")}
        </button>
        <Show when={state.busy}>
          <Btn label={language.t("orchestra.atlas.knowledge.translationCancel")} onClick={cancel} />
        </Show>
      </div>
      <Show when={state.busy}><p role="status">{language.t("orchestra.atlas.knowledge.translationPending")}</p></Show>
      <Show when={state.cancelled}><p role="status">{language.t("orchestra.atlas.knowledge.translationCancelled")}</p></Show>
      <Show when={state.error}><p class="atk-translation-error" role="alert">{errorText()}</p></Show>
      <Show when={state.cleanup}><p class="atk-translation-error" role="alert">{language.t("orchestra.atlas.knowledge.translationCleanupFailed")}</p></Show>
      <Show when={state.result}>{(result) => (
        <div class="atk-translation-result" data-translation-result data-source-id={result().origin.id} data-source-text-digest={result().textDigest}>
          <h4>{language.t("orchestra.atlas.knowledge.translationResult")}</h4>
          <p>{language.t("orchestra.atlas.knowledge.translationBy", {
            language: result().target.name, model: `${result().model.providerID}/${result().model.id}`,
          })}</p>
          <p>{language.t("orchestra.atlas.knowledge.translationResultNote")}</p>
          <div class="atk-translation-text" data-translated-text lang={result().target.id} dir="auto">{result().text}</div>
          <details class="atk-translation-identity">
            <summary>{language.t("orchestra.atlas.knowledge.translationIdentity")}</summary>
            <dl>
              <dt>{language.t("orchestra.atlas.knowledge.translationSource")}</dt><dd>{result().origin.label}</dd>
              <dt>{language.t("orchestra.atlas.knowledge.translationSourceID")}</dt><dd><code>{result().origin.id}</code></dd>
              <Show when={result().origin.path}>{(path) => <><dt>{language.t("orchestra.atlas.knowledge.translationPath")}</dt><dd><code>{path()}</code></dd></>}</Show>
              <Show when={result().origin.revision}>{(revision) => <><dt>{language.t("orchestra.atlas.knowledge.translationRevision")}</dt><dd><code>{revision()}</code></dd></>}</Show>
              <Show when={result().origin.manifestId}>{(manifest) => <><dt>{language.t("orchestra.atlas.knowledge.translationManifest")}</dt><dd><code>{manifest()}</code></dd></>}</Show>
              <dt>{language.t("orchestra.atlas.knowledge.translationDigest")}</dt><dd><code>{result().textDigest}</code></dd>
            </dl>
            <p>{language.t("orchestra.atlas.knowledge.translationDigestNote")}</p>
          </details>
        </div>
      )}</Show>
    </section>
  )
}
