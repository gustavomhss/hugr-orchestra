import { Dialog } from "@kobalte/core/dialog"
import { DialogHeader, DialogV2 } from "@orchestra/ui/v2/dialog-v2"
import { useDialog } from "@orchestra/ui/context/dialog"
import { For, Show, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { CAVEMAN_ID, INTENSITIES, intensity, seedText, type LlmBehavior } from "@/utils/llm-behaviors"
import { uuid } from "@/utils/uuid"

// Mark copied from the approved mock's plugins icon.
export function PluginIcon() {
  return (
    <svg class="plugins-ic" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 3h4a2 2 0 1 1 4 0h4v4a2 2 0 1 0 0 4v3h-4a2 2 0 1 0-4 0H2V3Z" />
    </svg>
  )
}

export function BehaviorDialog(props: {
  behavior?: LlmBehavior
  applied: boolean
  onSave: (next: LlmBehavior) => Promise<void>
  onRemove: (id: string) => void
}) {
  const language = useLanguage()
  const id = props.behavior?.id ?? uuid()
  const caveman = id === CAVEMAN_ID
  const shown = {
    name: props.behavior ? seedText(props.behavior, "name", language.t("orchestra.plugins.caveman.name")) : "",
    description: props.behavior
      ? seedText(props.behavior, "description", language.t("orchestra.plugins.caveman.description"))
      : "",
  }
  // Text the person left as shown keeps what is stored, so saving a new intensity does not freeze one language
  // into the profile's built-in behavior.
  const typed = (data: FormData, key: "name" | "description") => {
    const value = String(data.get(key)).trim()
    return props.behavior && value === shown[key] ? props.behavior[key] : value
  }
  return (
    <PluginsDialog
      title={
        props.behavior
          ? language.t("orchestra.plugins.dialog.configure", { name: shown.name })
          : language.t("orchestra.plugins.dialog.add")
      }
      subtitle={language.t(
        props.applied ? "orchestra.plugins.dialog.subtitle" : "orchestra.plugins.dialog.subtitleSaved",
      )}
      submit={language.t("orchestra.plugins.save")}
      onSubmit={(data) =>
        props.onSave({
          id,
          name: typed(data, "name"),
          description: typed(data, "description"),
          instructions: String(data.get("instructions")),
          enabled: props.behavior?.enabled ?? true,
          ...(caveman ? { intensity: INTENSITIES.find((item) => item === data.get("intensity")) ?? "full" } : {}),
        })
      }
    >
      <Field label={language.t("orchestra.plugins.field.name")}>
        <input name="name" type="text" required value={shown.name} />
      </Field>
      <Field label={language.t("orchestra.plugins.field.description")}>
        <input name="description" type="text" required value={shown.description} />
      </Field>
      <Show when={caveman && props.behavior}>
        {(behavior) => (
          <Field label={language.t("orchestra.plugins.field.intensity")}>
            <select name="intensity">
              <For each={INTENSITIES}>
                {(item) => (
                  <option value={item} selected={item === intensity(behavior())}>
                    {language.t(`orchestra.plugins.intensity.${item}`)}
                  </option>
                )}
              </For>
            </select>
          </Field>
        )}
      </Show>
      <Field label={language.t("orchestra.plugins.field.instructions")}>
        <textarea name="instructions">{props.behavior?.instructions ?? ""}</textarea>
      </Field>
      <Show when={props.behavior}>
        {(behavior) => (
          <button type="button" class="mx-btn" onClick={() => props.onRemove(behavior().id)}>
            {language.t("orchestra.plugins.remove")}
          </button>
        )}
      </Show>
    </PluginsDialog>
  )
}

export function RemoveDialog(props: { profile: string; onConfirm: () => Promise<void> }) {
  const language = useLanguage()
  return (
    <PluginsDialog
      title={language.t("orchestra.plugins.removeTitle")}
      subtitle={language.t("orchestra.plugins.removeSubtitle")}
      submit={language.t("orchestra.plugins.confirm")}
      onSubmit={props.onConfirm}
    >
      <p class="mx-note">{language.t("orchestra.plugins.removeNote", { profile: props.profile })}</p>
    </PluginsDialog>
  )
}

// Mock `.mx-dialog` markup inside the app's dialog layer, which owns focus, Escape and the backdrop.
// The header keeps the shared dialog close control (and its 24px target); plugins.css paints it as the mock.
function PluginsDialog(props: {
  title: string
  subtitle: string
  submit: string
  onSubmit: (data: FormData) => Promise<void>
  children: JSX.Element
}) {
  const language = useLanguage()
  const dialog = useDialog()
  const [state, setState] = createStore({ pending: false, failed: false })
  dialog.preventClose(() => state.pending)
  return (
    <DialogV2 fit containerClass="mx-dialog plugins-dialog">
      <form
        autocomplete="off"
        aria-busy={state.pending}
        onSubmit={async (event) => {
          event.preventDefault()
          if (state.pending) return
          const data = new FormData(event.currentTarget)
          setState({ pending: true, failed: false })
          try {
            await props.onSubmit(data)
            setState("pending", false)
            dialog.close()
          } catch (error) {
            console.error("failed to save plugin catalog", error)
            setState({ pending: false, failed: true })
          }
        }}
      >
        <DialogHeader closeDisabled={state.pending}>
          <div>
            <Dialog.Title>{props.title}</Dialog.Title>
            <Dialog.Description>{props.subtitle}</Dialog.Description>
          </div>
        </DialogHeader>
        <fieldset class="mx-dialog-body" disabled={state.pending}>
          {props.children}
          <Show when={state.failed}>
            <p class="mx-error" role="alert">{language.t("orchestra.plugins.writeFailed")}</p>
          </Show>
        </fieldset>
        <footer class="mx-dialog-foot">
          <button type="button" class="mx-btn" disabled={state.pending} onClick={() => dialog.close()}>
            {language.t("orchestra.plugins.cancel")}
          </button>
          <button type="submit" class="mx-btn primary" disabled={state.pending}>
            {state.pending ? language.t("orchestra.plugins.saving") : props.submit}
          </button>
        </footer>
      </form>
    </DialogV2>
  )
}

function Field(props: { label: string; children: JSX.Element }) {
  return (
    <label class="mx-field">
      <span>{props.label}</span>
      {props.children}
    </label>
  )
}
