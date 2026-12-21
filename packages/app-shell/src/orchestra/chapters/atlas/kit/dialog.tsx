import { createContext, type JSX, onCleanup, onMount, Show, useContext } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { backdropDismiss } from "../../dialog-backdrop"
import { Icon } from "./chips"

const DialogCloseContext = createContext<(close: () => void) => void>()
export const AtlasDialogActivityContext = createContext<{ busy: () => boolean; trackEdits: boolean }>()

// One native modal dialog (the mock's #dialog and its head()/foot()), like chapters/skills-dialog.tsx. The owner
// mounts it to open it and unmounts it in onClose; Escape, the backdrop and Cancel all close it.
export function AtDialog(props: {
  title: string
  text?: string
  wide?: boolean
  // A refusal the sheet cannot leave behind: a toast sits under the modal, so the reason shows here.
  error?: string
  // Opt-in protection for edited drafts and submitted operations. Existing callers
  // retain their close behavior until they declare these states explicitly.
  dirty?: boolean
  busy?: boolean
  trackEdits?: boolean
  onClose: () => void
  children: JSX.Element
  footer?: JSX.Element
}) {
  const language = useLanguage()
  const activity = useContext(AtlasDialogActivityContext)
  const busy = () => props.busy ?? activity?.busy() ?? false
  const [state, setState] = createStore({ discard: false, waiting: false, edited: false })
  const dirty = () => props.dirty ?? ((props.trackEdits ?? activity?.trackEdits) && state.edited)
  const focus = {
    opener: document.activeElement instanceof HTMLElement ? document.activeElement : undefined,
    input: undefined as HTMLElement | undefined,
  }
  const deferred = { close: undefined as (() => void) | undefined }
  const lifecycle = { disposing: false }
  let dialog!: HTMLDialogElement
  let guard: HTMLHeadingElement | undefined
  const requestClose = (close: () => void) => {
    if (busy()) return setState("waiting", true)
    if (!dirty()) return close()
    if (state.discard) return guard?.focus()
    focus.input = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    deferred.close = close
    setState("discard", true)
    queueMicrotask(() => guard?.focus())
  }
  // Clear the owner in this event; waiting for native close leaves a closed sheet
  // that can consume an immediate request to reopen the same form.
  const backdrop = backdropDismiss(() => requestClose(props.onClose))
  onMount(() => {
    dialog.showModal()
    dialog.querySelector<HTMLElement>("textarea, input")?.focus()
  })
  onCleanup(() => {
    // Direct Done/Cancel callbacks can unmount an open modal. Release its inert
    // background before restoring focus, without calling the owner twice.
    lifecycle.disposing = true
    if (dialog.open) dialog.close()
    if (focus.opener?.isConnected) focus.opener.focus({ preventScroll: true })
  })
  return (
    <DialogCloseContext.Provider value={requestClose}>
      <dialog
        ref={dialog}
        class="mx-dialog"
        classList={{ wide: !!props.wide }}
        data-atlas-dialog
        aria-labelledby="atlas-dialog-title"
        aria-describedby={props.text ? "atlas-dialog-description" : undefined}
        // A Kobalte layer behind this modal can take Escape on the document; the modal is the top layer, so it takes it first.
        on:keydown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return
          event.preventDefault()
          requestClose(props.onClose)
        }}
        onCancel={(event) => {
          event.preventDefault()
          requestClose(props.onClose)
        }}
        onClose={() => {
          if (!lifecycle.disposing) props.onClose()
        }}
        onPointerDown={backdrop.onPointerDown}
        onClick={backdrop.onClick}
      >
        <form
          autocomplete="off"
          onInput={() => setState("edited", true)}
          // Enter in a field clicks the sheet's confirm button (see AtDialogFoot); the submit itself does nothing more.
          onSubmit={(event) => event.preventDefault()}
        >
          <header class="mx-dialog-head">
            <div>
              <h2 id="atlas-dialog-title">{props.title}</h2>
            </div>
            <button
              type="button"
              class="mx-link atk-dialog-close"
              aria-label={language.t("orchestra.atlas.sheets.close")}
              onClick={() => requestClose(props.onClose)}
            >
              <Icon name="close" />
            </button>
          </header>
          <div class="mx-dialog-body">
            <Show when={props.text}>
              <p id="atlas-dialog-description" class="atk-dialog-intro">
                {props.text}
              </p>
            </Show>
            <Show when={state.waiting && busy()}>
              <p class="mx-note" role="status">
                {language.t("orchestra.atlas.knowledge.dialogBusy")}
              </p>
            </Show>
            <Show when={state.discard}>
              <section class="atk-discard-guard" role="alert" aria-labelledby="atlas-discard-title">
                <h3 id="atlas-discard-title" tabindex="-1" ref={guard}>
                  {language.t("orchestra.atlas.knowledge.discardTitle")}
                </h3>
                <p>{language.t("orchestra.atlas.knowledge.discardNote")}</p>
                <div>
                  <button
                    type="button"
                    class="mx-btn"
                    onClick={() => {
                      setState("discard", false)
                      focus.input?.focus()
                    }}
                  >
                    {language.t("orchestra.atlas.knowledge.keepEditing")}
                  </button>
                  <button
                    type="button"
                    class="mx-btn"
                    disabled={busy()}
                    onClick={() => {
                      if (!busy()) deferred.close?.()
                    }}
                  >
                    {language.t("orchestra.atlas.knowledge.discardDraft")}
                  </button>
                </div>
              </section>
            </Show>
            <Show when={props.error}>
              <p class="mx-error" role="alert">
                {props.error}
              </p>
            </Show>
            {props.children}
          </div>
          {props.footer}
        </form>
      </dialog>
    </DialogCloseContext.Provider>
  )
}

// The sheet footer: a note on the left, Cancel, then the primary action. The primary action is the form's submit
// button, so Enter in a field confirms like a click; while it is disabled, Enter does nothing.
export function AtDialogFoot(props: {
  note?: JSX.Element
  label: string
  onConfirm: () => void
  onCancel: () => void
  disabled?: boolean
}) {
  const language = useLanguage()
  const requestClose = useContext(DialogCloseContext)
  return (
    <footer class="mx-dialog-foot">
      <span class="at-foot-note">{props.note}</span>
      <button
        type="button"
        class="mx-btn"
        onClick={() => (requestClose ? requestClose(props.onCancel) : props.onCancel())}
      >
        {language.t("orchestra.atlas.kit.cancel")}
      </button>
      <button type="submit" class="mx-btn primary" disabled={props.disabled} onClick={() => props.onConfirm()}>
        {props.label}
      </button>
    </footer>
  )
}
