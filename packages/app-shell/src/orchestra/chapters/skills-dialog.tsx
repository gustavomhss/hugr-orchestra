import { onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Markdown } from "@orchestra/session-ui/markdown"
import { useLanguage } from "@/context/language"
import { backdropDismiss } from "./dialog-backdrop"
import type { SkillAccess, SkillEntry } from "./skills-data"

export type SkillDialogState =
  | { type: "add" }
  | { type: "read"; skill: SkillEntry; access: SkillAccess }
  | { type: "edit"; skill: SkillEntry; access: SkillAccess }
  | { type: "remove"; skill: SkillEntry }

export type SkillSaveInput = { name: string; description: string; content: string; path?: string; mtime?: number }

// One keyed native dialog per step. Reading has no form; only the explicit editor can submit a change.
export function SkillDialog(props: {
  state: SkillDialogState
  onClose: () => void
  onEdit: () => void
  onSave: (input: SkillSaveInput) => Promise<string | undefined>
  onRemove: (skill: SkillEntry) => Promise<string | undefined>
  onAskRemove: (skill: SkillEntry) => void
}) {
  const language = useLanguage()
  const [state, setState] = createStore({
    error: undefined as string | undefined,
    busy: false,
    view: "preview" as "preview" | "source",
    ready: false,
    sourceOnly: false,
  })
  const lifetime = { disposed: false }
  const skill = props.state.type === "add" ? undefined : props.state.skill
  const reading = props.state.type === "read"
  const editable = props.state.type === "add" || (props.state.type === "edit" && props.state.access === "edit")
  let dialog!: HTMLDialogElement

  onMount(() => {
    dialog.showModal()
    if (reading) void preparePreview()
  })
  onCleanup(() => {
    lifetime.disposed = true
  })

  // Skill source is untrusted. Markdown with raw HTML or image tokens stays in the exact-source reader:
  // never mount it in a renderer that accepts images, even briefly, because that could initiate a request.
  async function preparePreview() {
    const result = await inspectSkillSource(skill?.content ?? "").catch((error: unknown) => {
      console.error("Could not prepare skill preview", error)
      return true
    })
    if (lifetime.disposed) return
    setState({ ready: true, sourceOnly: result, view: result ? "source" : "preview" })
  }

  // A person closing the dialog never abandons a save in flight: a late failure must retain its editor.
  const dismiss = () => {
    if (!state.busy) dialog.close()
  }
  const backdrop = backdropDismiss(dismiss)

  async function run(action: () => Promise<string | undefined>) {
    if (state.busy) return
    setState({ busy: true, error: undefined })
    const failure = await action().catch((error: unknown) => {
      console.error("Could not change skill", error)
      return language.t("orchestra.skills.writeFailed")
    })
    if (lifetime.disposed) return
    setState({ busy: false, error: failure })
  }

  function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    const current = props.state
    if (current.type === "read") return
    if (current.type === "remove") return void run(() => props.onRemove(current.skill))
    const data = new FormData(event.currentTarget)
    void run(() =>
      props.onSave({
        name: String(data.get("name") ?? ""),
        description: String(data.get("description") ?? ""),
        content: String(data.get("instructions") ?? ""),
        path: skill?.location,
        mtime: skill?.mtime ?? undefined,
      }),
    )
  }

  const title = () => {
    if (props.state.type === "add") return language.t("orchestra.skills.dialog.add")
    if (props.state.type === "remove") return language.t("orchestra.skills.remove.title")
    return language.t(
      props.state.type === "edit" && props.state.access === "edit"
        ? "orchestra.skills.dialog.edit"
        : "orchestra.skills.dialog.read",
      { name: props.state.skill.name },
    )
  }
  const detail = () => {
    if (props.state.type === "add") return language.t("orchestra.skills.dialog.addDetail")
    if (props.state.type === "remove")
      return language.t("orchestra.skills.remove.detail", { location: props.state.skill.location })
    const location = props.state.skill.location
    if (props.state.access === "builtin") return language.t("orchestra.skills.dialog.builtin")
    if (props.state.access === "global") return language.t("orchestra.skills.dialog.global", { location })
    if (props.state.access === "governed") return language.t("orchestra.skills.dialog.governed", { location })
    if (props.state.access === "fixed") return language.t("orchestra.skills.dialog.fixed", { location })
    return language.t("orchestra.skills.location", { location })
  }

  return (
    <dialog
      ref={dialog}
      class="mx-dialog orchestra-skills-dialog"
      data-mode={reading ? "read" : "edit"}
      aria-labelledby="orchestra-skills-dialog-title"
      aria-busy={state.busy || (reading && !state.ready)}
      // A Kobalte layer behind this native modal can swallow Escape, so the top layer handles it first.
      on:keydown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return
        event.preventDefault()
        dismiss()
      }}
      onCancel={(event) => {
        if (state.busy) event.preventDefault()
      }}
      onClose={() => {
        if (!lifetime.disposed) props.onClose()
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
    >
      <div class="skills-dialog-frame">
        <header class="mx-dialog-head">
          <div>
            <h2 id="orchestra-skills-dialog-title">
              <bdi>{title()}</bdi>
            </h2>
            <p>
              <bdi>{detail()}</bdi>
            </p>
          </div>
          <button
            type="button"
            class="mx-link"
            aria-label={language.t("orchestra.skills.dialog.close")}
            disabled={state.busy}
            onClick={dismiss}
          >
            <svg class="orchestra-skills-ic" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
        </header>
        <Show
          when={reading}
          fallback={
            <form autocomplete="off" onSubmit={submit}>
              <div class="mx-dialog-body">
                <p class="mx-error" role="alert" dir="auto" hidden={!state.error}>
                  {state.error}
                </p>
                <Show
                  when={props.state.type !== "remove"}
                  fallback={<p class="mx-note">{language.t("orchestra.skills.remove.note")}</p>}
                >
                  <label class="mx-field">
                    <span>{language.t("orchestra.skills.dialog.name")}</span>
                    <input
                      name="name"
                      type="text"
                      dir="auto"
                      value={skill?.name ?? ""}
                      required
                      readOnly={!editable || state.busy}
                    />
                  </label>
                  <label class="mx-field">
                    <span>{language.t("orchestra.skills.dialog.description")}</span>
                    <input
                      name="description"
                      type="text"
                      dir="auto"
                      value={skill?.description ?? ""}
                      required
                      readOnly={!editable || state.busy}
                    />
                  </label>
                  <label class="mx-field">
                    <span>{language.t("orchestra.skills.content")}</span>
                    <textarea
                      name="instructions"
                      class="skills-instructions-editor"
                      dir="auto"
                      value={skill?.content ?? ""}
                      readOnly={!editable || state.busy}
                      rows={Math.max(6, Math.min(16, (skill?.content ?? "").split("\n").length))}
                    />
                  </label>
                  <Show when={props.state.type === "edit" && editable && skill}>
                    {(target) => (
                      <button
                        type="button"
                        class="mx-btn"
                        disabled={state.busy}
                        onClick={() => props.onAskRemove(target())}
                      >
                        {language.t("orchestra.skills.dialog.remove")}
                      </button>
                    )}
                  </Show>
                </Show>
              </div>
              <footer class="mx-dialog-foot">
                <button type="button" class="mx-btn" disabled={state.busy} onClick={dismiss}>
                  {language.t("orchestra.skills.dialog.cancel")}
                </button>
                <Show when={editable || props.state.type === "remove"}>
                  <button class="mx-btn primary" type="submit" disabled={state.busy}>
                    {language.t(
                      props.state.type === "remove"
                        ? "orchestra.skills.remove.confirm"
                        : "orchestra.skills.dialog.save",
                    )}
                  </button>
                </Show>
              </footer>
            </form>
          }
        >
          <div class="skills-reader-toolbar">
            <span class="skills-reader-label">{language.t("orchestra.skills.content")}</span>
            <div class="skills-source-filters" role="group" aria-label={language.t("orchestra.skills.reader.view")}>
              <button
                type="button"
                class="skills-source-filter"
                aria-pressed={state.view === "preview"}
                disabled={!state.ready || state.sourceOnly}
                onClick={() => setState("view", "preview")}
              >
                {language.t("orchestra.skills.reader.preview")}
              </button>
              <button
                type="button"
                class="skills-source-filter"
                aria-pressed={state.view === "source"}
                disabled={!state.ready}
                onClick={() => setState("view", "source")}
              >
                {language.t("orchestra.skills.reader.source")}
              </button>
            </div>
          </div>
          <div class="mx-dialog-body skills-reader-body">
            <Show when={skill?.description}>
              <p class="skills-reader-summary" dir="auto">{skill?.description}</p>
            </Show>
            <Show
              when={state.ready}
              fallback={
                <p class="mx-note" role="status">
                  {language.t("orchestra.skills.reader.loading")}
                </p>
              }
            >
              <Show when={state.sourceOnly}>
                <p class="mx-note skills-reader-notice">{language.t("orchestra.skills.reader.sourceOnly")}</p>
              </Show>
              <Show
                when={state.view === "source" || state.sourceOnly}
                fallback={
                  <article class="skills-reader-content" dir="auto" aria-label={language.t("orchestra.skills.content")}>
                    <Markdown text={skill?.content ?? ""} />
                  </article>
                }
              >
                <textarea
                  class="skills-reader-source"
                  name="instructions"
                  aria-label={language.t("orchestra.skills.content")}
                  value={skill?.content ?? ""}
                  readOnly
                  spellcheck={false}
                />
              </Show>
            </Show>
          </div>
          <footer class="mx-dialog-foot">
            <button type="button" class="mx-btn" onClick={dismiss}>
              {language.t("orchestra.skills.dialog.cancel")}
            </button>
            <Show when={props.state.type === "read" && props.state.access === "edit"}>
              <button type="button" class="mx-btn primary" onClick={props.onEdit}>
                {language.t("orchestra.skills.edit")}
              </button>
            </Show>
          </footer>
        </Show>
      </div>
    </dialog>
  )
}

async function inspectSkillSource(content: string) {
  const { Lexer, walkTokens } = await import("marked")
  const result = { sourceOnly: false }
  walkTokens(Lexer.lex(content), (token) => {
    if (token.type === "html" || token.type === "image") result.sourceOnly = true
    // The shared link renderer interpolates these fields into HTML. Marked keeps them literal, so a
    // quoted title, destination or escaped label can introduce markup without an html/image token.
    if (
      token.type === "link" &&
      (/[<>"]/.test(token.href) || /[<>"]/.test(token.title ?? "") || /[<>]/.test(token.text))
    )
      result.sourceOnly = true
  })
  return result.sourceOnly
}
