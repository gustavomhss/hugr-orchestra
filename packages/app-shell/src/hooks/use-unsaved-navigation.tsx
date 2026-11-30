import { Dialog } from "@kobalte/core/dialog"
import { useBeforeLeave } from "@solidjs/router"
import { useDialog } from "@orchestra/ui/context/dialog"
import { DialogV2 } from "@orchestra/ui/v2/dialog-v2"
import { createSignal, onCleanup, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"

type Options = {
  dirty: () => boolean
  busy?: () => boolean
  title: () => string
  description: () => string
  saveLabel: () => string
  save: () => Promise<string | void> | string | void
  discard?: () => void
}

// A profile change can precede the route change in the same click. Keep both intents until the user chooses,
// then apply the profile first. Drafts stay in their owning component; this guard stores callbacks only.
export function useUnsavedNavigation(options: Options) {
  const dialog = useDialog()
  const layout = useLayout()
  const pending: { current?: { selection?: () => void; navigation?: () => void; action?: () => void } } = {}

  const confirm = (action: () => void, kind: "selection" | "navigation" | "action" = "action") => {
    if (options.busy?.()) return false
    if (!options.dirty()) {
      action()
      return true
    }
    if (pending.current) {
      pending.current[kind] = action
      return false
    }
    const request = { [kind]: action }
    pending.current = request
    const element = () => {
      onCleanup(() => {
        if (pending.current === request) pending.current = undefined
      })
      return (
        <UnsavedDialog
          options={options}
          proceed={(close) => {
            if (pending.current !== request) return
            // Closing can dispose this dialog immediately. Claim the intent before its cleanup clears it.
            pending.current = undefined
            close()
            request.selection?.()
            request.navigation?.()
            request.action?.()
          }}
        />
      )
    }
    if (dialog.open) dialog.push(element)
    else dialog.showOwned(element)
    return false
  }

  useBeforeLeave((event) => {
    if (event.defaultPrevented || (!options.dirty() && !options.busy?.())) return
    event.preventDefault()
    confirm(() => event.retry(true), "navigation")
  })
  onCleanup(
    layout.home.beforeSelection((apply) => {
      if (!options.dirty() && !options.busy?.()) return true
      confirm(apply, "selection")
      return false
    }),
  )
  const unload = (event: BeforeUnloadEvent) => {
    if (!options.dirty() && !options.busy?.()) return
    event.preventDefault()
    event.returnValue = ""
  }
  window.addEventListener("beforeunload", unload)
  onCleanup(() => window.removeEventListener("beforeunload", unload))
  return (action: () => void) => confirm(action)
}

function UnsavedDialog(props: { options: Options; proceed: (close: () => void) => void }) {
  const language = useLanguage()
  const dialog = useDialog()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const lifetime = { active: true }
  onCleanup(() => (lifetime.active = false))
  dialog.preventClose(busy)
  const finish = () => props.proceed(() => dialog.close())
  const save = async () => {
    if (busy()) return
    setBusy(true)
    setError("")
    const failure = await Promise.resolve()
      .then(props.options.save)
      .catch(() => language.t("common.requestFailed"))
    if (!lifetime.active) return
    setBusy(false)
    if (failure) return setError(failure)
    finish()
  }
  return (
    <DialogV2 fit containerClass="mx-dialog">
      <header class="mx-dialog-head">
        <div>
          <Dialog.Title>{props.options.title()}</Dialog.Title>
          <Dialog.Description>{props.options.description()}</Dialog.Description>
        </div>
      </header>
      <Show when={error()}>
        {(message) => (
          <p role="alert" class="mx-error mx-dialog-body">
            {message()}
          </p>
        )}
      </Show>
      <footer class="mx-dialog-foot">
        <button type="button" class="mx-btn" autofocus disabled={busy()} onClick={() => dialog.close()}>
          {language.t("orchestra.unsaved.stay")}
        </button>
        <button
          type="button"
          class="mx-btn danger"
          disabled={busy()}
          onClick={() => {
            props.options.discard?.()
            finish()
          }}
        >
          {language.t("orchestra.unsaved.discard")}
        </button>
        <button type="button" class="mx-btn primary" disabled={busy()} onClick={() => void save()}>
          {busy() ? language.t("common.saving") : props.options.saveLabel()}
        </button>
      </footer>
    </DialogV2>
  )
}
