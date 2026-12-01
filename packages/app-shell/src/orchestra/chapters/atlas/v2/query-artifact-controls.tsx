import { Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import { captureInvestigation, exportQuery, type AtlasInvestigation, type AtlasPreviousExecution } from "./query-data"
import { saveInvestigation } from "./query-artifacts"
import { queryFlow, queryFlowOutline } from "./query-flow"
import { saveNarrative } from "./narrative-storage"
import "./query-artifacts.css"

export function AtlasQueryArtifactControls(props: {
  active: boolean
  document: AtlasInvestigation
  savedId: string
  busy: boolean
  api: AtlasWorkspaceAPI
  onSaved: (executionId: string, artifactId: string) => void
  onOpenFlow?: (id: string) => void
  onRerun: () => void
  onPrevious: (previous: AtlasPreviousExecution) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [state, setState] = createStore({
    target: undefined as
      | { document: AtlasInvestigation; artifactId: string; operationId: string; mode: "investigation" | "flow" }
      | undefined,
    title: "",
    initialTitle: "",
    saving: false,
    error: "",
    exportError: "",
  })
  const open = (mode: "investigation" | "flow") => {
    const document = captureInvestigation(
      props.document.result,
      props.document.question,
      props.document.previous,
      props.document.schemaVersion,
    )
    const title = document.question || document.result.scope.label
    setState({
      target: { document, artifactId: props.savedId, operationId: crypto.randomUUID(), mode },
      title,
      initialTitle: title,
      error: "",
    })
  }
  async function save() {
    const target = state.target
    const title = state.title.trim()
    if (!target || !title || state.saving) return
    const captured = captureInvestigation(
      target.document.result,
      target.document.question,
      target.document.previous,
      target.document.schemaVersion,
    )
    const mode = target.mode
    const operationId = target.operationId
    setState({ saving: true, error: "" })
    try {
      const stored = target.artifactId
        ? { state: "ok" as const, artifactId: target.artifactId }
        : await saveInvestigation(
            props.api,
            captured,
            mode === "flow" ? captured.question || captured.result.scope.label : title,
            language.t,
          )
      if (stored.state !== "ok") {
        console.error("Atlas investigation preservation refused", stored.state)
        setState(
          "error",
          language.t(
            stored.state === "conflict" ? "orchestra.atlas.query.saveConflict" : "orchestra.atlas.query.saveFailed",
          ),
        )
        return
      }
      setState("target", "artifactId", stored.artifactId)
      props.onSaved(captured.result.executionId, stored.artifactId)
      if (mode === "flow") {
        const document = queryFlow(captured, stored.artifactId, title, language.t)
        const response = await saveNarrative(props.api, "flow", document, title, operationId)
        if (response.state !== "ok") {
          console.error("Atlas investigation flow save refused", response.state)
          setState(
            "error",
            language.t(
              response.state === "conflict"
                ? "orchestra.atlas.query.saveConflict"
                : "orchestra.atlas.query.artifact.flowSaveFailed",
            ),
          )
          return
        }
        atlas.toast(language.t("orchestra.atlas.query.artifact.flowSaved"), "checkc")
        setState("target", undefined)
        if (props.active && props.document.result.executionId === captured.result.executionId)
          props.onOpenFlow?.(response.artifactId)
        return
      }
      setState("target", undefined)
      atlas.toast(language.t("orchestra.atlas.query.saved"), "checkc")
    } catch (error) {
      console.error("Atlas investigation artifact write failed", error)
      setState(
        "error",
        language.t(
          mode === "flow" && state.target?.artifactId
            ? "orchestra.atlas.query.artifact.flowSaveFailed"
            : "orchestra.atlas.query.saveFailed",
        ),
      )
    } finally {
      setState("saving", false)
    }
  }
  function download() {
    try {
      exportQuery(props.document)
      setState("exportError", "")
    } catch (error) {
      console.error("Atlas investigation export failed", error)
      setState("exportError", language.t("orchestra.atlas.query.exportFailed"))
    }
  }
  return (
    <div class="atq-artifact-controls">
      <Show when={props.document.previous}>
        {(previous) => (
          <div class="atq-lineage">
            <Icon name="history" />
            <span>
              {language.t("orchestra.atlas.query.artifact.previousExecution")}
              <code>{previous().executionId}</code>
            </span>
            <Btn
              label={language.t("orchestra.atlas.query.artifact.openPrevious")}
              onClick={() => props.onPrevious(previous())}
            />
          </div>
        )}
      </Show>
      <Show when={state.exportError}>
        <p class="atw-error" role="alert">
          {state.exportError}
        </p>
      </Show>
      <footer class="atq-result-actions">
        <div>
          <Icon name="lock" />
          <span>{language.t("orchestra.atlas.query.preserve")}</span>
        </div>
        <Btn
          icon="refresh"
          label={language.t("orchestra.atlas.query.artifact.rerun")}
          disabled={props.busy || state.saving}
          onClick={props.onRerun}
        />
        <Btn icon="download" label={language.t("orchestra.atlas.query.export")} onClick={download} />
        <Btn
          icon="workflow"
          label={language.t("orchestra.atlas.query.artifact.saveFlow")}
          disabled={props.busy || state.saving}
          onClick={() => open("flow")}
        />
        <Btn
          primary
          icon="stack"
          label={language.t(props.savedId ? "orchestra.atlas.query.saved" : "orchestra.atlas.query.save")}
          disabled={!!props.savedId || props.busy || state.saving}
          onClick={() => open("investigation")}
        />
      </footer>
      <Show when={state.target}>
        {(target) => (
          <AtDialog
            dirty={state.title !== state.initialTitle}
            busy={state.saving}
            error={state.error}
            title={language.t(
              target().mode === "flow" ? "orchestra.atlas.query.artifact.saveFlow" : "orchestra.atlas.query.save",
            )}
            text={language.t(
              target().mode === "flow"
                ? "orchestra.atlas.query.artifact.flowSaveNote"
                : "orchestra.atlas.query.saveDescription",
            )}
            onClose={() => setState("target", undefined)}
            footer={
              <AtDialogFoot
                label={language.t(
                  state.saving
                    ? "orchestra.atlas.query.saving"
                    : target().mode === "flow"
                      ? "orchestra.atlas.query.artifact.saveFlow"
                      : "orchestra.atlas.query.save",
                )}
                disabled={state.saving || !state.title.trim()}
                onCancel={() => setState("target", undefined)}
                onConfirm={() => void save()}
              />
            }
          >
            <label class="mx-field">
              <span>{language.t("orchestra.atlas.query.title")}</span>
              <input
                value={state.title}
                maxlength="200"
                disabled={state.saving}
                onInput={(event) => setState("title", event.currentTarget.value)}
              />
            </label>
            <Show when={target().mode === "flow"}>
              <div class="atq-flow-preview">
                <strong>
                  {language.t("orchestra.atlas.query.artifact.flowPreview", {
                    steps: queryFlowOutline(target().document).steps,
                  })}
                </strong>
                <p>
                  {language.t("orchestra.atlas.query.artifact.flowOmitted", {
                    included: queryFlowOutline(target().document).included,
                    total: queryFlowOutline(target().document).total,
                  })}
                </p>
                <code>{target().document.result.manifest.manifestId}</code>
              </div>
            </Show>
          </AtDialog>
        )}
      </Show>
    </div>
  )
}
