import { createEffect, createSignal, createUniqueId, onMount, Show, type JSX } from "solid-js"
import { useLanguage } from "@/context/language"
import type { Pipeline } from "./cicd-data"
import type { PipelineDefinition } from "./cicd-runner"
import { backdropDismiss } from "./dialog-backdrop"

// Marks copied from the mock's icon set (16-unit stroke icons).
export function CicdIcon(props: { children: JSX.Element }) {
  return (
    <svg class="cicd-ic" viewBox="0 0 16 16" aria-hidden="true">
      {props.children}
    </svg>
  )
}

export function PipelineMark() {
  return (
    <CicdIcon>
      <circle cx="3" cy="8" r="2" />
      <circle cx="13" cy="4" r="2" />
      <circle cx="13" cy="12" r="2" />
      <path d="M5 8h3V4h3M8 8v4h3" />
    </CicdIcon>
  )
}

// Native modal dialog shaped like the mock's `.mx-dialog`: top layer, blurred backdrop, Escape and
// outside clicks close it. `onSubmit` returning false keeps it open.
export function CicdDialog(props: {
  title: string
  detail: string
  submit?: string
  error?: string
  onSubmit?: (data: FormData) => false | void
  onClose: () => void
  children: JSX.Element
}) {
  const language = useLanguage()
  const id = createUniqueId()
  let dialog!: HTMLDialogElement
  const backdrop = backdropDismiss((target) => target.close())
  onMount(() => dialog.showModal())
  return (
    <dialog
      ref={dialog}
      class="mx-dialog cicd-dialog"
      aria-labelledby={`${id}-title`}
      // A Kobalte layer behind this modal (a navigation tooltip still open or animating out) takes Escape on the
      // document and cancels the native close. The modal is the top layer, so it takes Escape first.
      on:keydown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return
        event.preventDefault()
        dialog.close()
      }}
      onClose={() => props.onClose()}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
    >
      <form
        class="cicd-dialog-form"
        autocomplete="off"
        onSubmit={(event) => {
          event.preventDefault()
          if (props.onSubmit?.(new FormData(event.currentTarget)) === false) return
          dialog.close()
        }}
      >
        <header class="mx-dialog-head">
          <div>
            <h2 id={`${id}-title`} dir="auto">{props.title}</h2>
            <p dir="auto">{props.detail}</p>
          </div>
          <button
            type="button"
            class="mx-link"
            aria-label={language.t("orchestra.cicd.dialog.close")}
            onClick={() => dialog.close()}
          >
            <CicdIcon>
              <path d="m4 4 8 8m0-8-8 8" />
            </CicdIcon>
          </button>
        </header>
        <div class="mx-dialog-body">
          <Show when={props.error}>
            <p class="mx-error" role="alert" dir="auto">
              {props.error}
            </p>
          </Show>
          {props.children}
        </div>
        <footer class="mx-dialog-foot">
          <button type="button" class="mx-btn" onClick={() => dialog.close()}>
            {language.t("orchestra.cicd.dialog.cancel")}
          </button>
          <Show when={props.submit}>
            <button type="submit" class="mx-btn primary">
              {props.submit}
            </button>
          </Show>
        </footer>
      </form>
    </dialog>
  )
}

export function PipelineDialog(props: {
  pipeline?: Pipeline
  branch: string
  onSave: (definition: PipelineDefinition) => void
  onRemove: () => void
  onClose: () => void
}) {
  const language = useLanguage()
  const [error, setError] = createSignal("")
  const item = () => props.pipeline
  return (
    <CicdDialog
      title={
        props.pipeline
          ? language.t("orchestra.cicd.dialog.editTitle", { name: props.pipeline.name })
          : language.t("orchestra.cicd.new")
      }
      detail={language.t("orchestra.cicd.dialog.detail")}
      submit={language.t("orchestra.cicd.dialog.save")}
      error={error()}
      onClose={props.onClose}
      onSubmit={(data) => {
        const name = String(data.get("name") ?? "").trim()
        const command = String(data.get("command") ?? "")
          .replace(/\r\n?/g, "\n")
          .trim()
        const problem = !name
          ? "orchestra.cicd.field.nameRequired"
          : !command
            ? "orchestra.cicd.field.commandsRequired"
            : undefined
        if (problem) {
          setError(language.t(problem))
          return false
        }
        // Branch, trigger, environment and deploy have no inputs here: an existing pipeline keeps its stored
        // values, and a new one starts on the current branch.
        props.onSave({
          id: item()?.id ?? crypto.randomUUID(),
          name,
          branch: item()?.branch ?? props.branch,
          trigger: item()?.trigger ?? "manual",
          command,
          environment: item()?.environment ?? "preview",
          deploy: item()?.deploy ?? false,
        })
      }}
    >
      <label class="mx-field">
        <span>{language.t("orchestra.cicd.field.name")}</span>
        <input name="name" type="text" dir="auto" value={item()?.name ?? ""} required />
      </label>
      <label class="mx-field">
        <span>{language.t("orchestra.cicd.field.commands")}</span>
        <textarea
          name="command"
          class="cicd-command-editor"
          rows={6}
          dir="ltr"
          spellcheck={false}
          placeholder={language.t("orchestra.cicd.field.commandsPlaceholder")}
        >
          {item()?.command ?? ""}
        </textarea>
      </label>
      <Show when={item()}>
        <button type="button" class="mx-btn" onClick={() => props.onRemove()}>
          {language.t("orchestra.cicd.remove")}
        </button>
      </Show>
    </CicdDialog>
  )
}

export function LogsDialog(props: { pipeline: Pipeline; log: string; onAskMaestro: () => void; onClose: () => void }) {
  const language = useLanguage()
  let log!: HTMLPreElement
  // Follow the tail only while the reader remains there. Inspecting earlier output must not jump away.
  let follow = true
  createEffect(() => {
    if (props.pipeline.status !== "running" || !props.log || !follow || !log) return
    requestAnimationFrame(() => {
      if (!follow || !log.isConnected) return
      log.scrollTop = log.scrollHeight
    })
  })
  return (
    <CicdDialog
      title={language.t("orchestra.cicd.logsTitle", { name: props.pipeline.name })}
      detail={language.t("orchestra.cicd.logsDetail", {
        branch: props.pipeline.branch,
        status: language.t(`orchestra.cicd.status.${props.pipeline.status}`),
      })}
      onClose={props.onClose}
    >
      <pre ref={log} class="mx-log" dir="ltr" tabindex="0" role="region" aria-label={language.t("orchestra.cicd.logs")} data-slot="cicd-log" onScroll={(event) => { const el = event.currentTarget; follow = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }}>
        {props.log || language.t("orchestra.cicd.logsEmpty")}
      </pre>
      <button
        type="button"
        class="mx-btn"
        disabled={!props.log}
        onClick={() => {
          const url = URL.createObjectURL(new Blob([`${props.log}\n`], { type: "text/plain;charset=utf-8" }))
          const link = document.createElement("a")
          link.href = url
          link.download = `${props.pipeline.name}.log`
          link.click()
          // Keep the URL alive until the browser has consumed the download click.
          setTimeout(() => URL.revokeObjectURL(url), 1000)
        }}
      >
        {language.t("orchestra.cicd.download")}
      </button>
      <Show when={props.pipeline.status === "failed" || props.pipeline.status === "error"}>
        <button type="button" class="mx-btn primary" onClick={props.onAskMaestro}>
          {language.t("orchestra.cicd.askMaestro")}
        </button>
      </Show>
    </CicdDialog>
  )
}
