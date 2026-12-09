import { createResource, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import "./query-artifacts.css"

export function AtlasQueryLibrary(props: { active: boolean; api: AtlasWorkspaceAPI; onOpen: (id: string) => void }) {
  const language = useLanguage()
  const atlas = useAtlas()
  const [state, setState] = createStore({
    target: "",
    title: "",
    initialTitle: "",
    serverTitle: "",
    revision: 0,
    busy: false,
    conflict: false,
    error: "",
  })
  const [collection, { refetch }] = createResource(
    () => props.active,
    async () => {
      try {
        const value = await props.api.list()
        if (value.state !== "ok") throw new Error("Atlas investigation collection is unsupported")
        return value
      } catch (error) {
        console.error("Atlas investigation collection unavailable", error)
        throw error
      }
    },
  )
  const entries = () =>
    collection.error ? [] : (collection()?.entries.filter((entry) => entry.kind === "investigation") ?? [])
  async function reloadLabel() {
    setState("busy", true)
    try {
      const current = await props.api.list()
      const entry =
        current.state === "ok" &&
        current.entries.find((entry) => entry.artifactId === state.target && entry.kind === "investigation")
      if (!entry || current.state !== "ok") throw new Error("Saved investigation label no longer exists")
      setState({ revision: current.revision, serverTitle: entry.title, conflict: false, error: "" })
    } catch (error) {
      console.error("Atlas investigation label reload failed", error)
      setState("error", language.t("orchestra.atlas.query.artifact.labelUnavailable"))
    } finally {
      setState("busy", false)
    }
  }
  async function rename() {
    const id = state.target
    const title = state.title.trim()
    if (!id || !title || state.busy || state.conflict) return
    const revision = state.revision
    setState({ busy: true, error: "" })
    try {
      const result = await props.api.label({ id, title, expectedRevision: revision })
      if (result.state !== "ok") {
        console.error("Atlas investigation label update refused", result.state)
        setState({
          conflict: true,
          error: language.t(
            result.state === "conflict"
              ? "orchestra.atlas.query.artifact.labelConflict"
              : "orchestra.atlas.query.artifact.labelUnavailable",
          ),
        })
        return
      }
      setState("target", "")
      atlas.toast(language.t("orchestra.atlas.query.artifact.renamed"), "checkc")
      void refetch()
    } catch (error) {
      console.error("Atlas investigation rename failed", error)
      setState("error", language.t("orchestra.atlas.query.artifact.labelUnavailable"))
    } finally {
      setState("busy", false)
    }
  }
  return (
    <section class="atq-library">
      <header class="atw-page-heading">
        <span class="atw-eyebrow">{language.t("orchestra.atlas.query.savedEyebrow")}</span>
        <h1>{language.t("orchestra.atlas.query.savedList")}</h1>
        <p>{language.t("orchestra.atlas.query.savedDescription")}</p>
      </header>
      <Show when={collection.loading}>
        <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
      </Show>
      <Show when={collection.error}>
        <div class="atw-error" role="alert">
          <p>{language.t("orchestra.atlas.query.savedUnavailable")}</p>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
        </div>
      </Show>
      <Show when={!collection.error && !collection.loading}>
        <For
          each={entries()}
          fallback={
            <div class="atq-empty" role="status">
              <Icon name="search" />
              <h2>{language.t("orchestra.atlas.query.savedEmpty")}</h2>
              <p>{language.t("orchestra.atlas.query.savedEmptyHint")}</p>
            </div>
          }
        >
          {(entry) => (
            <div class="atq-saved-row">
              <button type="button" class="atq-saved-entry" onClick={() => props.onOpen(entry.artifactId)}>
                <span class="atq-symbol">
                  <Icon name="fact" />
                </span>
                <span>
                  <strong dir="auto" title={entry.title}>{entry.title}</strong>
                  <small>
                    <code dir="ltr" title={entry.artifactId}>{entry.artifactId.slice(0, 12)}</code>
                  </small>
                </span>
                <Icon name="arrow" />
              </button>
              <Btn
                label={language.t("orchestra.atlas.query.artifact.rename")}
                ariaLabel={language.t("orchestra.atlas.query.artifact.renameNamed", { title: entry.title })}
                onClick={() =>
                  setState({
                    target: entry.artifactId,
                    title: entry.title,
                    initialTitle: entry.title,
                    serverTitle: entry.title,
                    revision: collection()!.revision,
                    conflict: false,
                    error: "",
                  })
                }
              />
            </div>
          )}
        </For>
      </Show>
      <Show when={state.target}>
        <AtDialog
          dirty={state.title !== state.initialTitle}
          busy={state.busy}
          error={state.error}
          title={language.t("orchestra.atlas.query.artifact.rename")}
          text={language.t("orchestra.atlas.query.artifact.renameNote")}
          onClose={() => setState("target", "")}
          footer={
            <AtDialogFoot
              label={language.t(state.busy ? "orchestra.atlas.query.saving" : "orchestra.atlas.query.artifact.rename")}
              disabled={state.busy || state.conflict || !state.title.trim()}
              onCancel={() => setState("target", "")}
              onConfirm={() => void rename()}
            />
          }
        >
          <label class="mx-field">
            <span>{language.t("orchestra.atlas.query.title")}</span>
            <input
              dir="auto"
              value={state.title}
              maxlength="200"
              disabled={state.busy}
              onInput={(event) => setState("title", event.currentTarget.value)}
            />
          </label>
          <Show when={state.serverTitle !== state.initialTitle}>
            <p class="atq-flow-preview">
              {language.t("orchestra.atlas.query.artifact.currentLabel", { title: state.serverTitle })}
            </p>
          </Show>
          <Show when={state.conflict}>
            <Btn
              label={language.t("orchestra.atlas.query.artifact.reloadLabel")}
              disabled={state.busy}
              onClick={() => void reloadLabel()}
            />
          </Show>
        </AtDialog>
      </Show>
    </section>
  )
}
