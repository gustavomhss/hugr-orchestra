import { createEffect, createMemo, createResource, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasFlowDocument } from "@orchestra/schema/atlas-narrative"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import { atlasFlows } from "./flow-data"
import { exportNarrative, narrativeSource, readFlow, saveNarrative, snapshotNarrative } from "./narrative-storage"
import { investigationHref } from "./state"
import type { createWorkspaceModel } from "./model"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import type { AtlasSourceReference } from "./types"
import "./narrative.css"

export function AtlasFlowWorkspace(props: {
  active: boolean
  route: AtlasRoute
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
  onSelect: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const guides = createMemo(() => atlasFlows(props.workspace, language.t))
  const retained = new Map<string, AtlasFlowDocument>()
  const [state, setState] = createStore({
    saveOpen: false,
    title: "",
    initialTitle: "",
    saving: false,
    error: "",
    exportError: "",
    executionId: "",
  })
  const selected = () => props.route.query.flow ?? (props.route.view === "how" ? "fact-to-context" : undefined)
  const [flow, { refetch: refreshFlow }] = createResource(
    () => props.active && selected(),
    async (id) => {
      const cached = retained.get(id)
      if (cached) return cached
      const built = guides().find((guide) => guide.id === id)?.document
      if (built) {
        retained.set(id, built)
        return built
      }
      try {
        const result = await props.api.read(id)
        const document =
          result.state === "ok" && result.artifact.kind === "flow" ? readFlow(result.artifact.payload) : undefined
        if (!document) throw new Error("Atlas flow artifact is missing or invalid")
        retained.set(id, document)
        return document
      } catch (error) {
        console.error("Atlas flow could not be opened", error)
        throw error
      }
    },
  )
  const [collection, { refetch: refreshCollection }] = createResource(
    () => props.active && !selected(),
    async () => {
      try {
        const result = await props.api.list()
        if (result.state !== "ok") throw new Error("Atlas flow collection is unavailable")
        return result
      } catch (error) {
        console.error("Atlas flows could not be listed", error)
        throw error
      }
    },
  )
  const saved = () => {
    if (collection.error) return []
    const value = collection()
    return value?.state === "ok" ? value.entries.filter((entry) => entry.kind === "flow") : []
  }
  const current = () => (flow.error || flow.loading || !props.active || !selected() ? undefined : flow())
  const index = () =>
    props.route.query.step ? (current()?.steps.findIndex((step) => step.id === props.route.query.step) ?? -1) : 0
  const step = () => current()?.steps[index()]
  const available = () => {
    const item = step()
    return item ? props.workspace.nodes.has(item.objectId) : false
  }
  let heading: HTMLHeadingElement | undefined
  createEffect(() => {
    if (props.route.query.step && props.active) queueMicrotask(() => heading?.focus({ preventScroll: true }))
  })
  const open = (id: string) => atlas.setQuery({ flow: id, step: undefined })
  const goStep = (id: string) => atlas.setQuery({ step: id })

  async function save() {
    const value = current()
    if (!value || !state.title.trim() || state.saving) return
    const document = snapshotNarrative(value)
    setState({ saving: true, error: "" })
    try {
      const result = await saveNarrative(props.api, "flow", document, state.title.trim(), state.executionId)
      if (result.state !== "ok") {
        console.error("Atlas flow save was refused", result.state)
        return setState(
          "error",
          language.t(
            result.state === "conflict" ? "orchestra.atlas.query.saveConflict" : "orchestra.atlas.query.saveFailed",
          ),
        )
      }
      retained.set(result.artifactId, document)
      setState("saveOpen", false)
      atlas.toast(language.t("orchestra.atlas.narrative.flowSaved"), "checkc")
    } catch (error) {
      console.error("Atlas flow could not be saved", error)
      setState("error", language.t("orchestra.atlas.query.saveFailed"))
    } finally {
      setState("saving", false)
    }
  }
  function download() {
    const document = current()
    if (!document) return
    try {
      exportNarrative("flow", document)
      setState("exportError", "")
    } catch (error) {
      console.error("Atlas flow export failed", error)
      setState("exportError", language.t("orchestra.atlas.query.exportFailed"))
    }
  }

  return (
    <section class="atlas-v2 atn-page" data-atlas-v2="flow-workspace" hidden={!props.active}>
      <Show
        when={selected()}
        fallback={
          <>
            <header class="atn-header">
              <div>
                <span class="atw-eyebrow">{language.t("orchestra.atlas.narrative.understand")}</span>
                <h1>{language.t("orchestra.atlas.narrative.flowsTitle")}</h1>
                <p>{language.t("orchestra.atlas.narrative.flowsDescription")}</p>
              </div>
              <span class="atn-header-mark">
                <Icon name="workflow" />
              </span>
            </header>
            <div class="atn-section-heading">
              <h2>{language.t("orchestra.atlas.narrative.startHere")}</h2>
              <span>{language.t("orchestra.atlas.narrative.explanatory")}</span>
            </div>
            <div class="atn-guide-list">
              <For
                each={guides()}
                fallback={<p class="atn-empty" role="status">{language.t("orchestra.atlas.narrative.guidesUnavailable")}</p>}
              >
                {(guide, ordinal) => (
                  <button type="button" class="atn-guide" onClick={() => open(guide.id)}>
                    <span class="atn-ordinal">{String(ordinal() + 1).padStart(2, "0")}</span>
                    <span>
                      <strong dir="auto">{guide.document.title}</strong>
                      <small dir="auto">{guide.description}</small>
                    </span>
                    <span class="atn-count">
                      {language.t("orchestra.atlas.narrative.steps", { count: guide.document.steps.length })}
                    </span>
                    <Icon name="arrow" />
                  </button>
                )}
              </For>
            </div>
            <div class="atn-section-heading">
              <h2>{language.t("orchestra.atlas.narrative.savedFlows")}</h2>
              <Btn
                icon="refresh"
                ariaLabel={language.t("orchestra.atlas.v2.retry")}
                onClick={() => void refreshCollection()}
              />
            </div>
            <Show when={collection.loading}>
              <p class="atn-muted" role="status">
                {language.t("orchestra.atlas.v2.read.loading")}
              </p>
            </Show>
            <Show when={collection.error}>
              <p class="atw-error" role="alert">
                {language.t("orchestra.atlas.query.savedUnavailable")}
              </p>
            </Show>
            <div class="atn-guide-list">
              <For
                each={saved()}
                fallback={
                  <Show when={!collection.loading && !collection.error}>
                    <p class="atn-empty" role="status">{language.t("orchestra.atlas.narrative.noSavedFlows")}</p>
                  </Show>
                }
              >
                {(entry) => (
                  <button type="button" class="atn-guide" onClick={() => open(entry.artifactId)}>
                    <Icon name="workflow" />
                    <span>
                      <strong dir="auto">{entry.title}</strong>
                      <code dir="ltr" title={entry.artifactId}>{entry.artifactId.slice(0, 16)}</code>
                    </span>
                    <Icon name="arrow" />
                  </button>
                )}
              </For>
            </div>
          </>
        }
      >
        <button
          type="button"
          class="atv-back-link"
          onClick={() => atlas.setQuery({ flow: undefined, step: undefined })}
        >
          <Icon name="back" />
          {language.t("orchestra.atlas.narrative.allFlows")}
        </button>
        <Show when={flow.loading}>
          <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
        </Show>
        <Show when={flow.error || (!flow.loading && !current())}>
          <p class="atw-error" role="alert">
            {language.t("orchestra.atlas.narrative.flowUnavailable")}
          </p>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshFlow()} />
        </Show>
        <Show when={current()}>
          {(document) => (
            <>
              <header class="atn-flow-header">
                <div>
                  <span class="atw-eyebrow">
                    {language.t(
                      document().classification === "explanatory"
                        ? "orchestra.atlas.narrative.explanatory"
                        : "orchestra.atlas.narrative.declaredClassification",
                    )}
                  </span>
                  <h1 dir="auto">{document().title}</h1>
                  <p>{language.t("orchestra.atlas.narrative.flowNote")}</p>
                </div>
                <div class="atn-actions">
                  <Show when={document().origin.investigationId}>
                    {(id) => (
                      <Btn
                        icon="search"
                        label={language.t("orchestra.atlas.narrative.openInvestigation")}
                        onClick={() =>
                          atlas.go(
                            investigationHref(props.route, "queries", {
                              saved: id(),
                              execution: undefined,
                              collection: undefined,
                            }),
                          )
                        }
                      />
                    )}
                  </Show>
                  <Btn
                    icon="stack"
                    label={language.t("orchestra.atlas.narrative.saveFlow")}
                    onClick={() =>
                      setState({
                        saveOpen: true,
                        title: document().title,
                        initialTitle: document().title,
                        executionId: crypto.randomUUID(),
                        error: "",
                      })
                    }
                  />
                  <Btn icon="download" label={language.t("orchestra.atlas.query.export")} onClick={download} />
                </div>
              </header>
              <Show when={state.exportError}>
                <p class="atw-error" role="alert" dir="auto">
                  {state.exportError}
                </p>
              </Show>
              <Show when={document().manifest.manifestId !== props.workspace.manifest.manifestId}>
                <p class="atn-origin-note">
                  <Icon name="clock" />
                  {language.t("orchestra.atlas.narrative.historical")}
                </p>
              </Show>
              <div class="atn-flow-reader">
                <nav class="atn-step-nav" aria-label={language.t("orchestra.atlas.narrative.flowSteps")}>
                  <For each={document().steps}>
                    {(item, ordinal) => (
                      <button
                        type="button"
                        aria-current={index() === ordinal() ? "step" : undefined}
                        onClick={() => goStep(item.id)}
                      >
                        <span>{String(ordinal() + 1).padStart(2, "0")}</span>
                        <strong dir="auto">{item.title}</strong>
                      </button>
                    )}
                  </For>
                </nav>
                <Show
                  when={step()}
                  fallback={
                    <div class="atn-step-content">
                      <p class="atw-error" role="alert">
                        {language.t("orchestra.atlas.narrative.stepUnavailable")}
                      </p>
                      <Btn
                        label={language.t("orchestra.atlas.narrative.firstStep")}
                        onClick={() => goStep(document().steps[0].id)}
                      />
                    </div>
                  }
                >
                  {(item) => (
                    <article class="atn-step-content">
                      <span class="atw-eyebrow">
                        {language.t("orchestra.atlas.narrative.stepOf", {
                          current: index() + 1,
                          total: document().steps.length,
                        })}
                      </span>
                      <h2 ref={heading} tabindex="-1" dir="auto">
                        {item().title}
                      </h2>
                      <p class="atn-step-explanation" dir="auto">{item().explanation}</p>
                      <section class="atn-object-source">
                        <div>
                          <Icon name="code" />
                          <div>
                            <span>{language.t("orchestra.atlas.narrative.implementation")}</span>
                            <code dir="ltr">{item().objectId}</code>
                          </div>
                        </div>
                        <Show when={!available()}>
                          <p class="atn-origin-note">{language.t("orchestra.atlas.narrative.objectUnavailable")}</p>
                        </Show>
                        <div class="atn-actions">
                          <Btn
                            label={language.t("orchestra.atlas.narrative.inspect")}
                            icon="eye"
                            disabled={!available()}
                            onClick={() => props.onSelect(item().objectId)}
                          />
                          <For each={document().sources.filter((source) => item().sourceRefs.includes(source.id))}>
                            {(source) => (
                              <Btn
                                label={language.t("orchestra.atlas.v2.source.open", {
                                  name: source.label ?? source.path ?? source.id,
                                })}
                                icon="external"
                                onClick={() => props.onOpenSource(narrativeSource(source))}
                              />
                            )}
                          </For>
                        </div>
                      </section>
                      <Show when={item().action}>
                        <Btn
                          label={language.t("orchestra.atlas.narrative.openWorkspace")}
                          icon="arrow"
                          onClick={() =>
                            atlas.go(
                              investigationHref(props.route, item().action!, {
                                surface: item().action === "explore" ? "map" : undefined,
                              }),
                            )
                          }
                        />
                      </Show>
                      <details class="atn-reading">
                        <summary>
                          {language.t("orchestra.atlas.narrative.origin")}
                          <Icon name="chev" />
                        </summary>
                        <dl>
                          <dt>{language.t("orchestra.atlas.narrative.version")}</dt>
                          <dd>{document().origin.version}</dd>
                          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                          <dd>
                            <code dir="ltr">{document().manifest.manifestId}</code>
                          </dd>
                          <dt>{language.t("orchestra.atlas.narrative.classification")}</dt>
                          <dd>{language.t(`orchestra.atlas.narrative.classification.${document().classification}`)}</dd>
                        </dl>
                        <p>{language.t("orchestra.atlas.narrative.noExecutionClaim")}</p>
                        <Show when={document().evidenceRefs.length}>
                          <h3>{language.t("orchestra.atlas.narrative.declaredEvidence")}</h3>
                          <For
                            each={document().sources.filter((source) => document().evidenceRefs.includes(source.id))}
                          >
                            {(source) => (
                              <Btn
                                label={source.label ?? source.path ?? source.id}
                                icon="external"
                                onClick={() => props.onOpenSource(narrativeSource(source))}
                              />
                            )}
                          </For>
                        </Show>
                      </details>
                      <footer class="atn-step-controls">
                        <Btn
                          label={language.t("orchestra.atlas.narrative.previous")}
                          icon="back"
                          disabled={index() === 0}
                          onClick={() => goStep(document().steps[index() - 1].id)}
                        />
                        <span>
                          {index() + 1} / {document().steps.length}
                        </span>
                        <Show
                          when={item().next.length}
                          fallback={
                            <Btn
                              primary
                              label={language.t("orchestra.atlas.narrative.finish")}
                              onClick={() => atlas.setQuery({ flow: undefined, step: undefined })}
                            />
                          }
                        >
                          <For each={item().next}>
                            {(next) => (
                              <Btn
                                primary
                                label={
                                  item().next.length === 1
                                    ? language.t("orchestra.atlas.narrative.next")
                                    : language.t("orchestra.atlas.narrative.nextTo", {
                                        title: document().steps.find((entry) => entry.id === next)!.title,
                                      })
                                }
                                icon="arrow"
                                onClick={() => goStep(next)}
                              />
                            )}
                          </For>
                        </Show>
                      </footer>
                    </article>
                  )}
                </Show>
              </div>
            </>
          )}
        </Show>
      </Show>
      <Show when={state.saveOpen}>
        <AtDialog
          title={language.t("orchestra.atlas.narrative.saveFlow")}
          dirty={state.title !== state.initialTitle}
          busy={state.saving}
          error={state.error}
          onClose={() => setState("saveOpen", false)}
          footer={
            <AtDialogFoot
              label={language.t(state.saving ? "orchestra.atlas.query.saving" : "orchestra.atlas.narrative.saveFlow")}
              disabled={state.saving || !state.title.trim()}
              onCancel={() => setState("saveOpen", false)}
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
          <p class="atn-muted">{language.t("orchestra.atlas.narrative.savedFlowNote")}</p>
        </AtDialog>
      </Show>
    </section>
  )
}
