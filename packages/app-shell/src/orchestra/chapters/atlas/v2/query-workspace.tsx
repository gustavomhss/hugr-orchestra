import { createEffect, createMemo, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasQueryOperation, AtlasQueryPlanResult } from "@orchestra/schema/atlas-query"
import { useLanguage } from "@/context/language"
import { useModels } from "@/context/models"
import { useAtlas } from "../atlas-context"
import type { AtlasFact, AtlasModel } from "../atlas-model"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtlasReadAnswer } from "./read-answer"
import { AtlasQueryPlanPreview } from "./query-plan"
import {
  queryFacts,
  queryPresentation,
  savedQuery,
  captureInvestigation,
  type AtlasInvestigation,
  type AtlasPreviousExecution,
  type CompletedAtlasQuery,
} from "./query-data"
import type { createWorkspaceModel } from "./model"
import type { AtlasReadAnswerProps, AtlasReadMode, AtlasSourceReference } from "./types"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import { AtlasQueryArtifactControls } from "./query-artifact-controls"
import { AtlasQueryLibrary } from "./query-library"
import { saveInvestigation } from "./query-artifacts"
import { atlasObjectLocation } from "./reading-location"
import "./query-workspace.css"

const MODES: readonly AtlasReadMode[] = ["facts", "dependents", "briefing", "verify"]
type PreparedPlan = Extract<AtlasQueryPlanResult, { state: "planned" }>

export function AtlasQueryWorkspace(props: {
  active: boolean
  route: AtlasRoute
  model: AtlasModel
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
  onRead?: (result: CompletedAtlasQuery) => void
  onOpenFact: (fact: AtlasFact, result: CompletedAtlasQuery) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onSelect: (id: string) => void
  onOpenFlow?: (id: string) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const models = useModels()
  const [state, setState] = createStore({
    query: {
      mode: "facts" as AtlasReadMode,
      scopeId: props.route.query.queryScope ?? ".",
      text: props.route.query.queryText ?? "",
    },
    verification: { kind: "definition", target: "" } as NonNullable<AtlasQueryOperation["verification"]>,
    maxDepth: null as number | null,
    status: "idle" as AtlasReadAnswerProps["status"],
    result: undefined as CompletedAtlasQuery | undefined,
    question: "",
    error: "",
    prompt: "",
    modelKey: "",
    planning: false,
    plan: undefined as PreparedPlan | undefined,
    planAccepted: false,
    schemaVersion: 2 as 1 | 2,
    previous: null as AtlasPreviousExecution | null,
    persisting: false,
    persistError: "",
    savedId: "",
    cancelled: false,
  })
  const request = {
    query: undefined as AbortController | undefined,
    plan: undefined as AbortController | undefined,
    saved: undefined as AbortController | undefined,
  }
  let questionField: HTMLTextAreaElement | undefined
  createEffect(on(
    () => props.active && props.route.query.assistant === "1" && props.route.query.collection !== "saved",
    (open) => {
      if (open) queueMicrotask(() => questionField?.isConnected && questionField.focus())
    },
  ))
  const history = new Map<string, { document: AtlasInvestigation; artifactId: string }>()
  onCleanup(() => Object.values(request).forEach((controller) => controller?.abort()))
  createEffect(
    on(
      () => props.active,
      (active) => {
        if (active) return
        Object.values(request).forEach((controller) => controller?.abort())
        setState({ planning: false, status: state.result ? "ready" : "idle" })
      },
    ),
  )
  const choices = createMemo(() =>
    models.list().filter((model) => models.visible({ providerID: model.provider.id, modelID: model.id })),
  )
  const chosen = () => choices().find((model) => `${model.provider.id}/${model.id}` === state.modelKey) ?? choices()[0]
  const savedTab = () => props.route.query.collection === "saved"
  createEffect(() => {
    const mode = props.route.query.mode
    setState("query", {
      scopeId: props.route.query.queryScope ?? props.route.query.scope ?? ".",
      text: props.route.query.queryText ?? "",
      mode: MODES.includes(mode as AtlasReadMode) ? (mode as AtlasReadMode) : "facts",
    })
  })
  createEffect(on(
    [() => props.active, () => props.route.query.saved, () => props.route.query.execution],
    ([active, saved, id]) => {
      if (!active || saved) return
      // Returning from a source or the map resumes this result and its edited form.
      // Re-hydration is only for a different execution selected through history.
      if (state.result?.executionId === id) return
      // A history destination owns the result. A response for the abandoned
      // execution must not replace it just because Queries is still active.
      request.query?.abort()
      request.query = undefined
      request.plan?.abort()
      request.plan = undefined
      setState({ planning: false, persisting: false, error: "", persistError: "", cancelled: false })
      if (!id) {
        setState({ result: undefined, savedId: "", status: "idle", plan: undefined, planAccepted: false })
        return
      }
      const entry = history.get(id)
      if (!entry) {
        setState({
          result: undefined,
          savedId: "",
          status: "unavailable",
          error: language.t("orchestra.atlas.query.artifact.executionMissing"),
        })
        return
      }
      const stored = entry.document
      setState({
        result: stored.result,
        question: stored.question,
        previous: stored.previous,
        schemaVersion: stored.schemaVersion,
        status: "ready",
        savedId: entry.artifactId,
        planAccepted: false,
        maxDepth: stored.result.operation.maxDepth,
        query: {
          mode: MODES.includes(props.route.query.mode as AtlasReadMode)
            ? props.route.query.mode as AtlasReadMode : stored.result.operation.mode,
          scopeId: props.route.query.queryScope ?? stored.result.operation.scope,
          text: props.route.query.queryText ?? stored.result.operation.verification?.target ?? stored.result.operation.text,
        },
        ...(stored.result.operation.verification ? { verification: stored.result.operation.verification } : {}),
      })
    },
  ))
  createEffect(
    on([() => props.active, () => props.route.query.saved], ([active, id]) => {
      request.saved?.abort()
      if (!active || !id || id === state.savedId) return
      const controller = new AbortController()
      request.saved = controller
      void openSaved(id, controller)
    }),
  )
  const result = createMemo(() =>
    state.result ? queryPresentation(state.result, state.question, language.t) : undefined,
  )
  createEffect(() => {
    if (props.active && state.result) props.onRead?.(state.result)
  })
  const currentRead = () => props.workspace.manifest.manifestId
  const objectLocation = (id: string) => atlasObjectLocation(
    state.result?.manifest.manifestId, currentRead(), props.workspace.nodes.has(id),
  )
  const editedResult = () => {
    const operation = state.result?.operation
    if (!operation) return false
    return state.query.mode !== operation.mode || state.query.scopeId !== operation.scope ||
      state.query.text !== (operation.verification?.target ?? operation.text) ||
      (operation.mode === "dependents" && state.maxDepth !== operation.maxDepth) ||
      (operation.mode === "verify" && JSON.stringify({ ...state.verification, target: state.query.text }) !== JSON.stringify(operation.verification))
  }
  const investigation = (): AtlasInvestigation | undefined =>
    state.result
      ? { schemaVersion: state.schemaVersion, question: state.question, result: state.result, previous: state.previous }
      : undefined
  function remember(document: AtlasInvestigation, artifactId = "") {
    history.set(document.result.executionId, {
      document: captureInvestigation(document.result, document.question, document.previous, document.schemaVersion),
      artifactId,
    })
    if (history.size > 12) history.delete(history.keys().next().value!)
  }
  function markSaved(executionId: string, artifactId: string) {
    const entry = history.get(executionId)
    if (entry) history.set(executionId, { ...entry, artifactId })
    if (state.result?.executionId !== executionId) return
    setState("savedId", artifactId)
    if (props.active) atlas.setQuery({ saved: artifactId, execution: undefined })
  }
  function openPrevious(previous: AtlasPreviousExecution) {
    if (previous.artifactId)
      return atlas.setQuery({ saved: previous.artifactId, execution: undefined, collection: undefined })
    if (history.has(previous.executionId))
      return atlas.setQuery({ execution: previous.executionId, saved: undefined, collection: undefined })
    setState("persistError", language.t("orchestra.atlas.query.artifact.previousUnavailable"))
  }

  function changeQuery(patch: Partial<typeof state.query>, closeAssistant = false) {
    request.plan?.abort()
    setState("query", patch)
    setState({ planAccepted: false, plan: undefined, planning: false, error: "", cancelled: false })
    atlas.setQuery({
      queryScope: state.query.scopeId,
      mode: state.query.mode,
      queryText: state.query.text,
      ...(closeAssistant ? { assistant: undefined } : {}),
    }, true)
  }

  async function run(repeat = false) {
    if (!props.active || state.status === "loading" || state.persisting) return
    request.saved?.abort()
    request.plan?.abort()
    request.query?.abort()
    const controller = new AbortController()
    request.query = controller
    const prior = investigation()
    const capturedPrior =
      prior && captureInvestigation(prior.result, prior.question, prior.previous, prior.schemaVersion)
    const priorArtifactId = state.savedId
    const query = { ...state.query }
    const operation: AtlasQueryOperation =
      repeat && capturedPrior
        ? capturedPrior.result.operation
        : {
            mode: query.mode,
            scope: query.scopeId,
            text: query.mode === "facts" ? query.text : "",
            maxDepth: query.mode === "dependents" ? state.maxDepth : null,
            verification: query.mode === "verify" ? { ...state.verification, target: query.text } : null,
          }
    const question =
      repeat && capturedPrior ? capturedPrior.question : state.planAccepted ? state.prompt.trim() : query.text
    const expectedManifestId = !repeat && state.planAccepted && state.plan ? state.plan.manifestId : currentRead()
    setState({ status: "loading", planning: false, error: "", persistError: "", cancelled: false })
    try {
      const preserved =
        repeat && capturedPrior && !priorArtifactId
          ? await (async () => {
              setState("persisting", true)
              return saveInvestigation(
                props.api,
                capturedPrior,
                capturedPrior.question || capturedPrior.result.scope.label,
                language.t,
              )
            })()
          : undefined
      if (preserved && preserved.state !== "ok") {
        console.error("Atlas previous investigation preservation refused", preserved.state)
        setState({ status: "ready", persistError: language.t("orchestra.atlas.query.artifact.previousSaveFailed") })
        return
      }
      if (preserved?.state === "ok" && capturedPrior) markSaved(capturedPrior.result.executionId, preserved.artifactId)
      if (controller.signal.aborted || !props.active || request.query !== controller) return
      setState("persisting", false)
      const previous: AtlasPreviousExecution | null = capturedPrior
        ? {
            executionId: capturedPrior.result.executionId,
            artifactId: preserved?.state === "ok" ? preserved.artifactId : priorArtifactId || null,
            manifestId: capturedPrior.result.manifest.manifestId,
            operationDigest: capturedPrior.result.identity.operationDigest,
          }
        : null
      const response = await props.api.query(
        { operation, expectedManifestId, executionId: crypto.randomUUID() },
        controller.signal,
      )
      if (controller.signal.aborted || !props.active || request.query !== controller) return
      if (response.state !== "ok") {
        console.error("Atlas query was refused", response.reason)
        setState({
          status: response.state === "invalid" ? "error" : "unavailable",
          error: language.t(
            response.state === "changed" ? "orchestra.atlas.query.changed" : "orchestra.atlas.query.unavailable",
          ),
        })
        return
      }
      const captured = captureInvestigation(response, question, previous)
      remember(captured)
      setState({
        result: response,
        question,
        previous,
        schemaVersion: 2,
        status: "ready",
        savedId: "",
        planAccepted: false,
        query: {
          mode: operation.mode,
          scopeId: operation.scope,
          text: operation.verification?.target ?? operation.text,
        },
        maxDepth: operation.maxDepth,
        ...(operation.verification ? { verification: operation.verification } : {}),
      })
      atlas.setQuery({
        assistant: undefined,
        execution: response.executionId,
        saved: undefined,
        collection: undefined,
        queryScope: operation.scope,
        mode: operation.mode,
        queryText: operation.verification?.target ?? operation.text,
      })
      if (repeat || previous?.artifactId) {
        setState("persisting", true)
        try {
          const stored = await saveInvestigation(props.api, captured, question || response.scope.label, language.t)
          if (stored.state !== "ok") throw new Error(`Atlas linked investigation save refused: ${stored.state}`)
          markSaved(response.executionId, stored.artifactId)
        } catch (error) {
          console.error("Atlas reexecution completed but its new artifact could not be saved", error)
          if (state.result?.executionId === response.executionId)
            setState("persistError", language.t("orchestra.atlas.query.artifact.linkedSaveFailed"))
          else atlas.toast(language.t("orchestra.atlas.query.artifact.linkedSaveFailed"), "warning")
        }
      }
    } catch (error) {
      if (controller.signal.aborted) return
      console.error("Atlas query failed", error)
      setState({ status: "error", error: language.t("orchestra.atlas.workspace.queryError") })
    } finally {
      if (request.query === controller) setState("persisting", false)
    }
  }

  function cancel() {
    request.query?.abort()
    request.saved?.abort()
    setState({ status: state.result ? "ready" : "idle", cancelled: true })
  }

  async function plan() {
    const model = chosen()
    if (!model || !state.prompt.trim()) return
    request.plan?.abort()
    const controller = new AbortController()
    request.plan = controller
    setState({ planning: true, plan: undefined, error: "", planAccepted: false })
    try {
      const response = await props.api.plan(
        {
          question: state.prompt.trim(),
          scope: state.query.scopeId,
          expectedManifestId: currentRead(),
          providerID: model.provider.id,
          modelID: model.id,
        },
        controller.signal,
      )
      if (controller.signal.aborted || !props.active || request.plan !== controller) return
      if (response.state !== "planned") {
        console.error("Atlas query plan was refused", response.reason)
        setState(
          "error",
          language.t(
            response.state === "changed" ? "orchestra.atlas.query.changed" : "orchestra.atlas.query.planUnavailable",
          ),
        )
        return
      }
      setState("plan", response)
    } catch (error) {
      if (controller.signal.aborted) return
      console.error("Atlas question interpretation failed", error)
      setState("error", language.t("orchestra.atlas.query.planUnavailable"))
    } finally {
      if (request.plan === controller) setState("planning", false)
    }
  }

  function acceptPlan() {
    const plan = state.plan
    if (!plan || plan.manifestId !== currentRead()) return
    changeQuery({
      mode: plan.operation.mode,
      scopeId: plan.operation.scope,
      text: plan.operation.verification?.target ?? plan.operation.text,
    }, true)
    setState({ plan, maxDepth: plan.operation.maxDepth, planAccepted: true })
    if (plan.operation.verification) setState("verification", plan.operation.verification)
  }

  async function openSaved(id: string, controller: AbortController) {
    request.query?.abort()
    request.plan?.abort()
    setState({ status: "loading", error: "", result: undefined, planning: false, planAccepted: false, plan: undefined })
    try {
      const response = await props.api.read(id, controller.signal)
      if (controller.signal.aborted || !props.active || request.saved !== controller) return
      const stored =
        response.state === "ok" && response.artifact.kind === "investigation"
          ? savedQuery(response.artifact.payload)
          : undefined
      if (!stored) {
        console.error("Saved Atlas investigation is unavailable or inconsistent", id)
        setState({ status: "unavailable", error: language.t("orchestra.atlas.query.savedUnavailable"), savedId: id })
        return
      }
      remember(stored, id)
      setState({
        result: stored.result,
        question: stored.question,
        previous: stored.previous,
        schemaVersion: stored.schemaVersion,
        status: "ready",
        savedId: id,
        maxDepth: stored.result.operation.maxDepth,
        query: {
          mode: stored.result.operation.mode,
          scopeId: stored.result.operation.scope,
          text: stored.result.operation.verification?.target ?? stored.result.operation.text,
        },
      })
      if (stored.result.operation.verification) setState("verification", stored.result.operation.verification)
      atlas.setQuery(
        {
          assistant: undefined,
          queryScope: stored.result.operation.scope,
          mode: stored.result.operation.mode,
          queryText: stored.result.operation.verification?.target ?? stored.result.operation.text,
        },
        true,
      )
    } catch (error) {
      if (controller.signal.aborted) return
      console.error("Saved Atlas investigation failed to open", error)
      setState({ status: "error", error: language.t("orchestra.atlas.query.savedUnavailable"), savedId: id })
    }
  }

  function retrySaved() {
    const id = props.route.query.saved
    if (!id || !props.active) return
    request.saved?.abort()
    const controller = new AbortController()
    request.saved = controller
    void openSaved(id, controller)
  }

  return (
    <section class="atlas-v2 atq-workspace" data-atlas-v2="queries-workspace" hidden={!props.active}>
      <div class="atq-topbar">
        <nav class="atq-tabs" aria-label={language.t("orchestra.atlas.query.workspace")}>
          <button
            type="button"
            aria-current={!savedTab() ? "page" : undefined}
            onClick={() => atlas.setQuery({ collection: undefined })}
          >
            {language.t("orchestra.atlas.query.reading")}
          </button>
          <button
            type="button"
            aria-current={savedTab() ? "page" : undefined}
            onClick={() => atlas.setQuery({ collection: "saved" })}
          >
            {language.t("orchestra.atlas.query.savedList")}
          </button>
        </nav>
        <Show when={!savedTab()}>
          <Btn
            icon="sparkle"
            label={language.t("orchestra.atlas.query.ask")}
            onClick={() => atlas.setQuery({ assistant: props.route.query.assistant === "1" ? undefined : "1" })}
          />
        </Show>
      </div>
      <Show
        when={savedTab()}
        fallback={
          <>
            <Show when={props.route.query.assistant === "1"}>
              <section class="atq-assistant">
                <div class="atq-assistant-heading">
                  <span class="atq-symbol">
                    <Icon name="sparkle" />
                  </span>
                  <div>
                    <h2>{language.t("orchestra.atlas.query.askTitle")}</h2>
                    <p>{language.t("orchestra.atlas.query.askDescription")}</p>
                  </div>
                </div>
                <label class="atv-field">
                  <span>{language.t("orchestra.atlas.query.question")}</span>
                  <textarea
                    ref={questionField}
                    dir="auto"
                    rows="3"
                    value={state.prompt}
                    placeholder={language.t("orchestra.atlas.query.questionPlaceholder")}
                    onInput={(event) => {
                      request.plan?.abort()
                      setState({
                        prompt: event.currentTarget.value,
                        plan: undefined,
                        planAccepted: false,
                        planning: false,
                      })
                    }}
                  />
                </label>
                <div class="atq-assistant-actions" aria-busy={state.planning}>
                  <label class="atv-field">
                    <span>{language.t("orchestra.atlas.sheets.delegate.model")}</span>
                    <select
                      disabled={!choices().length || state.planning}
                      value={chosen() ? `${chosen()!.provider.id}/${chosen()!.id}` : ""}
                      onChange={(event) => setState("modelKey", event.currentTarget.value)}
                    >
                      <Show when={!choices().length}>
                        <option value="">{language.t("orchestra.atlas.sheets.delegate.noModel")}</option>
                      </Show>
                      <For each={choices()}>
                        {(model) => (
                          <option value={`${model.provider.id}/${model.id}`} dir="auto">
                            {model.provider.name} · {model.name}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                  <Btn
                    primary
                    icon="arrow"
                    label={language.t(
                      state.planning ? "orchestra.atlas.query.interpreting" : "orchestra.atlas.query.interpret",
                    )}
                    disabled={!chosen() || !state.prompt.trim() || state.planning}
                    onClick={() => void plan()}
                  />
                  <Show when={state.planning}>
                    <Btn
                      label={language.t("orchestra.atlas.query.cancel")}
                      onClick={() => {
                        request.plan?.abort()
                        setState("planning", false)
                      }}
                    />
                  </Show>
                </div>
                <Show when={state.plan}>
                  {(plan) => (
                    <AtlasQueryPlanPreview
                      plan={plan()}
                      currentManifestId={currentRead()}
                      disabled={state.planning}
                      onAccept={acceptPlan}
                    />
                  )}
                </Show>
                <Show when={state.error}>
                  <p class="atw-error" role="alert">
                    {state.error}
                  </p>
                </Show>
              </section>
            </Show>
            <Show when={state.result && state.result.manifest.manifestId !== currentRead()}>
              <p class="atq-notice" role="status">
                <Icon name="history" />
                {language.t("orchestra.atlas.query.historical")}
              </p>
            </Show>
            <Show when={state.cancelled}>
              <p class="atq-notice" role="status">
                {language.t("orchestra.atlas.query.cancelled")}
              </p>
            </Show>
            <Show when={state.persistError}>
              <p class="atq-notice atw-error" role="alert">
                {state.persistError}
              </p>
            </Show>
            <Show when={state.persisting}>
              <p class="atq-notice" role="status">
                {language.t("orchestra.atlas.query.artifact.savingLinked")}
              </p>
            </Show>
            <Show
              when={
                props.route.query.saved &&
                (state.status === "error" || state.status === "unavailable" || state.status === "idle")
              }
            >
              <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={retrySaved} />
            </Show>
            <Show when={editedResult()}>
              <p class="atq-notice" role="status" data-atlas-query-unexecuted>
                <Icon name="info" />
                {language.t("orchestra.atlas.query.editedResult")}
              </p>
            </Show>
            <AtlasReadAnswer
              query={state.query}
              scopes={[...props.workspace.nodes.values()].filter(
                (node) =>
                  node.id === state.query.scopeId ||
                  node.id === "." ||
                  (node.kind !== "file" && node.path.split("/").length <= 2),
              )}
              availableModes={MODES}
              status={state.persisting ? "loading" : state.status}
              error={state.error}
              result={result()}
              verification={state.verification}
              maxDepth={state.maxDepth}
              onChangeVerification={(value) => {
                setState("verification", value)
                setState("planAccepted", false)
              }}
              onChangeDepth={(value) => {
                setState("maxDepth", value)
                setState("planAccepted", false)
              }}
              onChangeQuery={changeQuery}
              onRun={() => void run()}
              onCancel={state.persisting ? undefined : cancel}
              onOpenFact={(key) => {
                const captured = state.result
                const fact = captured && queryFacts(captured).find((row) => row.key === key)
                if (captured && fact) props.onOpenFact(fact, captured)
              }}
              objectLocation={objectLocation}
              onSelect={(id) => { if (objectLocation(id) === "available") props.onSelect(id) }}
              onOpenSource={props.onOpenSource}
            />
            <Show when={investigation()}>
              {(document) => (
                <AtlasQueryArtifactControls
                  active={props.active}
                  document={document()}
                  savedId={state.savedId}
                  busy={state.status === "loading" || state.persisting}
                  api={props.api}
                  onSaved={markSaved}
                  onOpenFlow={props.onOpenFlow}
                  onRerun={() => void run(true)}
                  onPrevious={openPrevious}
                />
              )}
            </Show>
          </>
        }
      >
        <AtlasQueryLibrary
          active={props.active}
          api={props.api}
          onOpen={(id) => atlas.setQuery({ saved: id, collection: undefined, execution: undefined })}
        />
      </Show>
    </section>
  )
}
