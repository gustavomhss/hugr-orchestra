import { createContext, createUniqueId, type JSX, onCleanup, onMount, Show, useContext } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { backdropDismiss } from "../../dialog-backdrop"

// One native modal dialog (the mock's #dialog and its head()/foot()), like chapters/skills-dialog.tsx. The owner
// mounts it to open it and unmounts it in onClose. Every dismissal shares the pending-action guard.
const DialogAction = createContext<{
  busy: () => boolean
  dismiss: (close?: () => void) => void
  confirm: (action: () => void | Promise<unknown>) => Promise<void>
}>()

export function AtDialog(props: {
  title: string
  text?: string
  wide?: boolean
  // A refusal the sheet cannot leave behind: a toast sits under the modal, so the reason shows here.
  error?: string
  busy?: boolean
  initialFocus?: "cancel"
  onClose: () => void
  children: JSX.Element
  footer?: JSX.Element
}) {
  const language = useLanguage()
  const title = createUniqueId()
  const [state, setState] = createStore({ running: false, error: "" })
  let dialog!: HTMLDialogElement
  let mounted = true
  const busy = () => !!props.busy || state.running
  const dismiss = (close = props.onClose) => {
    if (mounted && !busy()) close()
  }
  const confirm = async (action: () => void | Promise<unknown>) => {
    if (busy()) return
    setState({ running: true, error: "" })
    try {
      // One guard covers the whole operation, including draft → emit and their refreshes.
      await action()
    } catch (error) {
      console.error(error)
      if (mounted) setState("error", language.t("common.requestFailed"))
    } finally {
      if (mounted) setState("running", false)
    }
  }
  const backdrop = backdropDismiss(() => dismiss())
  onMount(() => {
    dialog.showModal()
    dialog
      .querySelector<HTMLElement>(props.initialFocus === "cancel" ? '[data-slot="atlas-cancel"]' : "textarea, input")
      ?.focus()
  })
  onCleanup(() => {
    mounted = false
    // Closing before removal lets the native dialog restore its invoker's focus.
    if (dialog.open) dialog.close()
  })
  return (
    <DialogAction.Provider value={{ busy, dismiss, confirm }}>
      <dialog
        ref={dialog}
        class="mx-dialog"
        classList={{ wide: !!props.wide }}
        aria-labelledby={title}
        aria-busy={busy()}
        // A Kobalte layer behind this modal can take Escape on the document; the modal is the top layer, so it takes it first.
        on:keydown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return
          event.preventDefault()
          event.stopPropagation()
          dismiss()
        }}
        onCancel={(event) => {
          event.preventDefault()
          dismiss()
        }}
        onClose={() => dismiss()}
        onPointerDown={backdrop.onPointerDown}
        onClick={backdrop.onClick}
      >
        <form
          autocomplete="off"
          // Enter in a field clicks the sheet's confirm button (see AtDialogFoot); the submit itself does nothing more.
          onSubmit={(event) => event.preventDefault()}
        >
          <header class="mx-dialog-head">
            <div>
              <h2 id={title}>{props.title}</h2>
              <Show when={props.text}>
                <p>{props.text}</p>
              </Show>
            </div>
          </header>
          <div class="mx-dialog-body">
            <Show when={props.error || state.error}>
              <p class="mx-error" role="alert">
                {props.error || state.error}
              </p>
            </Show>
            {props.children}
          </div>
          {props.footer}
        </form>
      </dialog>
    </DialogAction.Provider>
  )
}

// The sheet footer: a note on the left, Cancel, then the primary action. The primary action is the form's submit
// button, so Enter in a field confirms like a click; while it is disabled, Enter does nothing.
export function AtDialogFoot(props: {
  note?: JSX.Element
  label: string
  cancelLabel?: string
  onConfirm: () => void | Promise<unknown>
  onCancel: () => void
  busy?: boolean
  disabled?: boolean
}) {
  const language = useLanguage()
  const dialog = useContext(DialogAction)
  const busy = () => !!props.busy || !!dialog?.busy()
  return (
    <footer class="mx-dialog-foot">
      <span class="at-foot-note">{props.note}</span>
      <button
        type="button"
        class="mx-btn"
        data-slot="atlas-cancel"
        disabled={busy()}
        onClick={() => {
          if (!busy()) dialog ? dialog.dismiss(props.onCancel) : props.onCancel()
        }}
      >
        {props.cancelLabel ?? language.t("orchestra.atlas.kit.cancel")}
      </button>
      <button
        type="submit"
        class="mx-btn primary"
        disabled={props.disabled || busy()}
        onClick={() => {
          if (props.disabled || busy()) return
          if (dialog) void dialog.confirm(props.onConfirm)
          else void props.onConfirm()
        }}
      >
        {props.label}
      </button>
    </footer>
  )
}
