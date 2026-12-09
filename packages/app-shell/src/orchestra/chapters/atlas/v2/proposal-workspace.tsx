import { createEffect, createMemo, createResource, For, Show } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { Schema } from "effect"
import type { AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { atlasProposal, proposalStatus } from "./proposal-data"
import { exportNarrative, narrativeSource, readProposal, saveNarrative, snapshotNarrative } from "./narrative-storage"
import { AtlasProposalDialogs, type AtlasProposalReviewTarget } from "./proposal-dialogs"
import type { createWorkspaceModel } from "./model"
import type { AtlasSourceReference } from "./types"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import "./proposal.css"

export function AtlasProposalWorkspace(props: {
  active: boolean
  route: AtlasRoute
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
  onSelect: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [state, setState] = createStore({
    document: undefined as AtlasProposalDocument | undefined,
    loaded: "",
    dirty: false,
    importing: false,
    input: "",
    error: "",
    mapping: "",
    accept: undefined as AtlasProposalReviewTarget | undefined,
    actor: "",
    evidence: "",
    criteria: [] as string[],
    saveOpen: false,
    saving: false,
    title: "",
    initialTitle: "",
    exportError: "",
    executionId: "",
    draftVersion: 0,
  })
  const drafts = new Map<string, { document: AtlasProposalDocument; dirty: boolean }>()
  const starter = createMemo(() => atlasProposal(props.workspace, language.t))
  const selected = () => props.route.query.proposal
  const comparison = () => props.route.query.dataContext === "compare"
  const elementId = () => props.route.query.element ?? state.document?.elements[0]?.id
  const element = () => state.document?.elements.find((item) => item.id === elementId())
  const mappings = () =>
    state.document?.mappings.flatMap((mapping, index) =>
      mapping.elementId === elementId() ? [{ mapping, index }] : [],
    ) ?? []
  const sources = createMemo(() =>
    [...props.workspace.nodes.values()]
      .filter((node) => node.kind === "file" && node.id.toLowerCase().includes(state.mapping.toLowerCase()))
      .slice(0, 80),
  )
  const [collection, { refetch: refreshCollection }] = createResource(
    () => props.active && !selected(),
    async () => {
      try {
        const result = await props.api.list()
        if (result.state !== "ok") throw new Error("Atlas proposal collection is unavailable")
        return result
      } catch (error) {
        console.error("Atlas proposals unavailable", error)
        throw error
      }
    },
  )
  const [opened, { refetch: refreshOpened }] = createResource(
    () => props.active && selected(),
    async (id) => {
      try {
        const local = drafts.get(id)
        if (local) return { id, ...local }
        if (id === "atlas-read-contract") {
          const document = starter()
          if (!document) throw new Error("Atlas proposal starter is unavailable")
          drafts.set(id, { document: snapshotNarrative(document), dirty: false })
          return { id, document, dirty: false }
        }
        const result = await props.api.read(id)
        const document =
          result.state === "ok" && result.artifact.kind === "proposal"
            ? readProposal(result.artifact.payload)
            : undefined
        if (!document) throw new Error("Atlas proposal artifact is missing or invalid")
        drafts.set(id, { document: snapshotNarrative(document), dirty: false })
        return { id, document, dirty: false }
      } catch (error) {
        console.error("Atlas proposal could not be read", error)
        throw error
      }
    },
  )
  const saved = () => {
    if (collection.error) return []
    const value = collection()
    return value?.state === "ok" ? value.entries.filter((entry) => entry.kind === "proposal") : []
  }
  const unsaved = createMemo(() => {
    // Session drafts use detached snapshots; this counter makes the local list reactive.
    state.draftVersion
    return [...drafts.entries()].filter(([id, entry]) => id.startsWith("draft-") && entry.dirty)
  })
  createEffect(() => {
    if (!props.active || opened.error || opened.loading) return
    const value = opened()
    const id = selected()
    if (!id || !value || value.id !== id || state.loaded === id) return
    setState("document", reconcile(snapshotNarrative(value.document)))
    setState({ loaded: id, dirty: value.dirty, mapping: "", error: "", exportError: "" })
  })
  const change = (next: AtlasProposalDocument) => {
    const origin = selected()
    if (state.saving || !origin || state.loaded !== origin || !props.active) return
    const id = origin.startsWith("draft-") ? origin : `draft-${crypto.randomUUID()}`
    const captured = snapshotNarrative(next)
    drafts.set(id, { document: captured, dirty: true })
    setState("draftVersion", (version) => version + 1)
    setState("document", reconcile(snapshotNarrative(captured)))
    setState({ loaded: id, dirty: true })
    if (id !== origin) atlas.setQuery({ proposal: id })
  }
  const choose = (id: string) => atlas.setQuery({ proposal: id, element: undefined })
  const document = () =>
    props.active && !opened.error && !opened.loading && state.loaded === selected() ? state.document : undefined

  function importProposal() {
    try {
      const value = readProposal(Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(state.input))
      if (!value) throw new Error("Atlas proposal references are invalid")
      const id = `draft-${crypto.randomUUID()}`
      drafts.set(id, { document: snapshotNarrative(value), dirty: true })
      setState("draftVersion", (version) => version + 1)
      setState("document", reconcile(snapshotNarrative(value)))
      setState({ loaded: id, dirty: true, importing: false, input: "", error: "" })
      choose(id)
    } catch (error) {
      console.error("Atlas proposal import refused", error)
      setState("error", language.t("orchestra.atlas.narrative.proposal.importInvalid"))
    }
  }

  function associate() {
    const value = document()
    const item = element()
    const node = props.workspace.nodes.get(state.mapping)
    if (
      !value ||
      !item ||
      !node ||
      node.kind !== "file" ||
      value.mappings.some(
        (mapping) =>
          mapping.elementId === item.id &&
          mapping.objectId === node.id &&
          mapping.manifestId === props.workspace.manifest.manifestId,
      )
    )
      return
    const source = { ...props.workspace.source(node), id: `code:${props.workspace.manifest.manifestId}:${node.id}` }
    change({
      ...value,
      sources: value.sources.some((entry) => entry.id === source.id) ? value.sources : [...value.sources, source],
      manifests: value.manifests.some((manifest) => manifest.manifestId === props.workspace.manifest.manifestId)
        ? value.manifests
        : [...value.manifests, props.workspace.manifest],
      mappings: [
        ...value.mappings,
        {
          elementId: item.id,
          objectId: node.id,
          sourceRef: source.id,
          manifestId: props.workspace.manifest.manifestId,
          state: "suggested",
          criteria: [],
          evidence: "",
        },
      ],
    })
    setState("mapping", "")
  }

  const reviewValid = () => {
    const target = state.accept
    const value = document()
    const mapping = target && value?.mappings[target.index]
    return (
      !!target &&
      !!mapping &&
      target.proposalId === selected() &&
      mapping.state === "suggested" &&
      mapping.elementId === target.mapping.elementId &&
      mapping.objectId === target.mapping.objectId &&
      mapping.sourceRef === target.mapping.sourceRef &&
      mapping.manifestId === target.mapping.manifestId &&
      mapping.manifestId === props.workspace.manifest.manifestId &&
      props.workspace.nodes.has(mapping.objectId) &&
      !state.saving
    )
  }
  function beginReview(index: number) {
    const value = document()
    if (!value || !selected()) return
    const captured = snapshotNarrative(value)
    const mapping = captured.mappings[index]
    const item = captured.elements.find((element) => element.id === mapping?.elementId)
    if (!mapping || !item) return
    setState({
      accept: { proposalId: selected()!, index, mapping, element: item },
      actor: "",
      criteria: [],
      evidence: "",
    })
  }
  function acceptMapping() {
    const value = document()
    const target = state.accept
    if (!value || !target || !reviewValid() || !state.actor.trim() || !state.evidence.trim() || !state.criteria.length)
      return
    if (state.criteria.some((id) => !target.element.criteria.some((criterion) => criterion.id === id))) return
    change({
      ...value,
      mappings: value.mappings.map((entry, index) =>
        index === target.index
          ? {
              ...entry,
              state: "accepted",
              actor: state.actor.trim(),
              acceptedAt: new Date().toISOString(),
              criteria: [...state.criteria],
              evidence: state.evidence.trim(),
            }
          : entry,
      ),
    })
    setState("accept", undefined)
  }

  async function save() {
    const current = document()
    const origin = selected()
    if (!current || !origin || !state.title.trim() || state.saving) return
    const value = snapshotNarrative(current)
    setState({ saving: true, error: "" })
    try {
      const result = await saveNarrative(props.api, "proposal", value, state.title.trim(), state.executionId)
      if (result.state !== "ok") {
        console.error("Atlas proposal save was refused", result.state)
        return setState(
          "error",
          language.t(
            result.state === "conflict" ? "orchestra.atlas.query.saveConflict" : "orchestra.atlas.narrative.saveFailed",
          ),
        )
      }
      drafts.set(result.artifactId, { document: value, dirty: false })
      if (origin.startsWith("draft-")) drafts.set(origin, { document: value, dirty: false })
      setState("draftVersion", (version) => version + 1)
      setState("saveOpen", false)
      if (props.active && selected() === origin && state.loaded === origin) {
        setState("document", reconcile(snapshotNarrative(value)))
        setState({ dirty: false, loaded: result.artifactId })
        atlas.setQuery({ proposal: result.artifactId })
      }
      atlas.toast(language.t("orchestra.atlas.narrative.proposal.saved"), "checkc")
      if (props.active && !selected()) void refreshCollection()
    } catch (error) {
      console.error("Atlas proposal could not be saved", error)
      setState("error", language.t("orchestra.atlas.narrative.saveFailed"))
    } finally {
      setState("saving", false)
    }
  }
  function download() {
    const value = document()
    if (!value) return
    try {
      exportNarrative("proposal", value)
      setState("exportError", "")
    } catch (error) {
      console.error("Atlas proposal export failed", error)
      setState("exportError", language.t("orchestra.atlas.query.exportFailed"))
    }
  }

  return (
    <section class="atlas-v2 atn-page" data-atlas-v2="proposal-workspace" hidden={!props.active}>
      <Show
        when={!selected()}
        fallback={
          <button
            type="button"
            class="atv-back-link"
            onClick={() => atlas.setQuery({ proposal: undefined, element: undefined })}
          >
            <Icon name="back" />
            {language.t("orchestra.atlas.narrative.proposal.all")}
          </button>
        }
      >
        <header class="atn-header">
          <div>
            <span class="atw-eyebrow">{language.t("orchestra.atlas.narrative.proposal.eyebrow")}</span>
            <h1>{language.t("orchestra.atlas.narrative.proposal.title")}</h1>
            <p>{language.t("orchestra.atlas.narrative.proposal.description")}</p>
          </div>
          <Btn
            label={language.t("orchestra.atlas.narrative.proposal.import")}
            icon="plus"
            onClick={() => setState("importing", !state.importing)}
          />
        </header>
        <Show when={state.importing}>
          <div class="atn-import">
            <label class="atv-field">
              <span>{language.t("orchestra.atlas.narrative.proposal.importLabel")}</span>
              <textarea
                value={state.input}
                dir="ltr"
                spellcheck={false}
                maxlength="2000000"
                onInput={(event) => setState("input", event.currentTarget.value)}
              />
            </label>
            <p class="atn-muted">{language.t("orchestra.atlas.narrative.proposal.importHint")}</p>
            <Show when={state.error}>
              <p class="atw-error" role="alert" dir="auto">
                {state.error}
              </p>
            </Show>
            <Btn
              primary
              label={language.t("orchestra.atlas.narrative.proposal.openImport")}
              disabled={!state.input.trim()}
              onClick={importProposal}
            />
          </div>
        </Show>
        <Show when={starter()}>
          {(value) => (
            <div class="atn-guide-list">
              <button type="button" class="atn-guide" onClick={() => choose("atlas-read-contract")}>
                <span class="atn-ordinal">01</span>
                <span>
                  <strong dir="auto" title={value().title}>{value().title}</strong>
                  <small>{language.t("orchestra.atlas.narrative.proposal.starterDescription")}</small>
                </span>
                <Icon name="arrow" />
              </button>
            </div>
          )}
        </Show>
        <Show when={unsaved().length}>
          <div class="atn-section-heading">
            <h2>{language.t("orchestra.atlas.narrative.proposal.drafts")}</h2>
          </div>
          <div class="atn-guide-list">
            <For each={unsaved()}>
              {([id, entry]) => (
                <button type="button" class="atn-guide" onClick={() => choose(id)}>
                  <Icon name="stack" />
                  <span>
                    <strong dir="auto" title={entry.document.title}>{entry.document.title}</strong>
                    <small>{language.t("orchestra.atlas.narrative.unsaved")}</small>
                  </span>
                  <Icon name="arrow" />
                </button>
              )}
            </For>
          </div>
        </Show>
        <div class="atn-section-heading">
          <h2>{language.t("orchestra.atlas.narrative.proposal.savedList")}</h2>
          <Btn
            icon="refresh"
            ariaLabel={language.t("orchestra.atlas.v2.retry")}
            onClick={() => void refreshCollection()}
          />
        </div>
        <Show when={collection.error}>
          <p class="atw-error" role="alert">
            {language.t("orchestra.atlas.narrative.proposal.readFailed")}
          </p>
        </Show>
        <Show when={collection.loading}>
          <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
        </Show>
        <div class="atn-guide-list">
          <For
            each={saved()}
            fallback={
              <Show when={!collection.loading && !collection.error}>
                <p class="atn-empty" role="status">{language.t("orchestra.atlas.narrative.proposal.empty")}</p>
              </Show>
            }
          >
            {(entry) => (
              <button type="button" class="atn-guide" onClick={() => choose(entry.artifactId)}>
                <Icon name="relations" />
                <span>
                  <strong dir="auto" title={entry.title}>{entry.title}</strong>
                  <code dir="ltr" title={entry.artifactId}>{entry.artifactId.slice(0, 16)}</code>
                </span>
                <Icon name="arrow" />
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={selected() && opened.loading}>
        <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
      </Show>
      <Show when={selected() && (opened.error || (!opened.loading && !document()))}>
        <p class="atw-error" role="alert">
          {language.t("orchestra.atlas.narrative.proposal.readFailed")}
        </p>
        <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshOpened()} />
      </Show>
      <Show when={selected() ? document() : undefined}>
        {(value) => (
          <>
            <header class="atn-flow-header">
              <div>
                <span class="atw-eyebrow">
                  {value().version} · {value().owner}
                </span>
                <h1><bdi>{value().title}</bdi></h1>
                <p>{language.t("orchestra.atlas.narrative.proposal.comparisonNote")}</p>
              </div>
              <div class="atn-actions">
                <Show when={state.dirty}>
                  <span class="atp-unsaved">{language.t("orchestra.atlas.narrative.unsaved")}</span>
                </Show>
                <Btn
                  primary
                  icon="stack"
                  label={language.t("orchestra.atlas.narrative.proposal.save")}
                  disabled={state.saving}
                  onClick={() =>
                    setState({
                      saveOpen: true,
                      title: value().title,
                      initialTitle: value().title,
                      executionId: crypto.randomUUID(),
                      error: "",
                    })
                  }
                />
                <Btn icon="download" label={language.t("orchestra.atlas.query.export")} onClick={download} />
              </div>
            </header>
            <Show when={state.exportError}>
              <p class="atw-error" role="alert">
                {state.exportError}
              </p>
            </Show>
            <div class="atp-context">
              <nav aria-label={language.t("orchestra.atlas.narrative.proposal.context")}>
                <button
                  type="button"
                  aria-current={!comparison() ? "page" : undefined}
                  onClick={() => atlas.setQuery({ dataContext: "proposal" })}
                >
                  {language.t("orchestra.atlas.narrative.proposal.view")}
                </button>
                <button
                  type="button"
                  aria-current={comparison() ? "page" : undefined}
                  onClick={() => atlas.setQuery({ dataContext: "compare" })}
                >
                  {language.t("orchestra.atlas.narrative.proposal.compare")}
                </button>
              </nav>
              <Btn
                icon="external"
                label={value().origin.label ?? value().origin.id}
                onClick={() => props.onOpenSource(narrativeSource(value().origin))}
              />
            </div>
            <Show when={!comparison()}>
              <section class="atp-assumptions">
                <h2>{language.t("orchestra.atlas.narrative.proposal.assumptions")}</h2>
                <ul>
                  <For each={value().assumptions}>{(assumption) => <li>{assumption}</li>}</For>
                </ul>
              </section>
            </Show>
            <div class="atp-layout">
              <nav class="atp-elements" aria-label={language.t("orchestra.atlas.narrative.proposal.elements")}>
                <For each={value().elements}>
                  {(item, ordinal) => (
                    <button
                      type="button"
                      aria-current={elementId() === item.id ? "true" : undefined}
                      onClick={() => atlas.setQuery({ element: item.id })}
                    >
                      <span class="atn-ordinal">{String(ordinal() + 1).padStart(2, "0")}</span>
                      <div>
                        <strong dir="auto" title={item.title}>{item.title}</strong>
                        <span class="atp-status" data-state={proposalStatus(value(), item.id)}>
                          {language.t(`orchestra.atlas.narrative.proposal.status.${proposalStatus(value(), item.id)}`)}
                        </span>
                      </div>
                      <Icon name="chev" />
                    </button>
                  )}
                </For>
              </nav>
              <Show
                when={element()}
                fallback={
                  <div class="atp-detail">
                    <p class="atw-error" role="alert">
                      {language.t("orchestra.atlas.narrative.proposal.elementUnavailable")}
                    </p>
                    <Btn
                      label={language.t("orchestra.atlas.narrative.proposal.firstElement")}
                      onClick={() => atlas.setQuery({ element: value().elements[0].id })}
                    />
                  </div>
                }
              >
                {(item) => (
                  <article class="atp-detail">
                    <span class="atw-eyebrow">{language.t("orchestra.atlas.narrative.proposal.planned")}</span>
                    <h2><bdi>{item().title}</bdi></h2>
                    <p dir="auto">{item().intent}</p>
                    <h3>{language.t("orchestra.atlas.narrative.proposal.criteria")}</h3>
                    <p class="atp-review-note">
                      {language.t("orchestra.atlas.narrative.proposal.reviewDeclarationNote")}
                    </p>
                    <ul class="atp-criteria">
                      <For each={item().criteria}>
                        {(criterion) => (
                          <li>
                            <Icon
                              name={
                                mappings().some(
                                  ({ mapping }) =>
                                    mapping.state === "accepted" && mapping.criteria.includes(criterion.id),
                                )
                                  ? "checkc"
                                  : "minusc"
                              }
                            />
                            <span dir="auto">{criterion.text}</span>
                          </li>
                        )}
                      </For>
                    </ul>
                    <Show when={!comparison()}>
                      <div class="atp-relations">
                        <For
                          each={value().relations.filter(
                            (relation) => relation.from === item().id || relation.to === item().id,
                          )}
                        >
                          {(relation) => (
                            <button
                              type="button"
                              onClick={() =>
                                atlas.setQuery({ element: relation.from === item().id ? relation.to : relation.from })
                              }
                            >
                              <Icon name="relations" />
                              <span dir="auto">{relation.label}</span>
                              <strong>
                                {
                                  value().elements.find(
                                    (entry) => entry.id === (relation.from === item().id ? relation.to : relation.from),
                                  )?.title
                                }
                              </strong>
                              <Icon name="arrow" />
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                    <Show when={comparison()}>
                      <div class="atn-section-heading">
                        <h3>{language.t("orchestra.atlas.narrative.proposal.correspondences")}</h3>
                        <span>{mappings().length}</span>
                      </div>
                      <For
                        each={mappings()}
                        fallback={<p class="atn-empty" role="status">{language.t("orchestra.atlas.narrative.proposal.noMapping")}</p>}
                      >
                        {({ mapping, index }) => (
                          <section class="atp-mapping" data-state={mapping.state}>
                            <header>
                              <Icon name="code" />
                              <code dir="ltr" title={mapping.objectId}>{mapping.objectId}</code>
                              <span class="atp-status">
                                {language.t(
                                  mapping.state === "accepted"
                                    ? "orchestra.atlas.narrative.proposal.status.accepted"
                                    : "orchestra.atlas.narrative.proposal.status.suggested",
                                )}
                              </span>
                            </header>
                            <Show when={mapping.state === "accepted"}>
                              <p>{mapping.evidence}</p>
                              <small>
                                {language.t("orchestra.atlas.narrative.proposal.recordedReviewer", {
                                  actor: mapping.actor ?? "",
                                  at: mapping.acceptedAt ?? "",
                                })}
                              </small>
                            </Show>
                            <Show when={mapping.manifestId !== props.workspace.manifest.manifestId}>
                              <p class="atn-origin-note">{language.t("orchestra.atlas.narrative.historical")}</p>
                            </Show>
                            <div class="atn-actions">
                              <Btn
                                icon="eye"
                                label={language.t("orchestra.atlas.narrative.inspect")}
                                disabled={!props.workspace.nodes.has(mapping.objectId)}
                                onClick={() => props.onSelect(mapping.objectId)}
                              />
                              <Btn
                                icon="external"
                                label={language.t("orchestra.atlas.narrative.source")}
                                onClick={() => {
                                  const source = value().sources.find((entry) => entry.id === mapping.sourceRef)
                                  if (source) props.onOpenSource(narrativeSource(source))
                                }}
                              />
                              <Show when={mapping.state === "suggested"}>
                                <Btn
                                  primary
                                  label={language.t("orchestra.atlas.narrative.proposal.reviewMapping")}
                                  disabled={
                                    !props.workspace.nodes.has(mapping.objectId) ||
                                    mapping.manifestId !== props.workspace.manifest.manifestId
                                  }
                                  onClick={() => beginReview(index)}
                                />
                              </Show>
                              <Btn
                                label={language.t("orchestra.atlas.narrative.proposal.removeMapping")}
                                onClick={() =>
                                  change({
                                    ...value(),
                                    mappings: value().mappings.filter((_, position) => position !== index),
                                  })
                                }
                              />
                            </div>
                            <details class="atp-mapping-origin">
                              <summary>{language.t("orchestra.atlas.narrative.origin")}</summary>
                              <code dir="ltr" title={mapping.manifestId}>{mapping.manifestId}</code>
                              <code dir="ltr" title={mapping.sourceRef}>{mapping.sourceRef}</code>
                            </details>
                          </section>
                        )}
                      </For>
                      <div class="atp-associate">
                        <label class="atv-field">
                          <span>{language.t("orchestra.atlas.narrative.proposal.associateSource")}</span>
                          <input
                            value={state.mapping}
                            dir="ltr"
                            list="atlas-proposal-sources"
                            placeholder={language.t("orchestra.atlas.narrative.proposal.sourcePlaceholder")}
                            onInput={(event) => setState("mapping", event.currentTarget.value)}
                          />
                          <datalist id="atlas-proposal-sources">
                            <For each={sources()}>{(node) => <option value={node.id} />}</For>
                          </datalist>
                        </label>
                        <Btn
                          icon="plus"
                          label={language.t("orchestra.atlas.narrative.proposal.suggest")}
                          disabled={
                            props.workspace.nodes.get(state.mapping)?.kind !== "file" ||
                            value().mappings.some(
                              (mapping) =>
                                mapping.elementId === item().id &&
                                mapping.objectId === state.mapping &&
                                mapping.manifestId === props.workspace.manifest.manifestId,
                            )
                          }
                          onClick={associate}
                        />
                      </div>
                    </Show>
                  </article>
                )}
              </Show>
            </div>
          </>
        )}
      </Show>
      <AtlasProposalDialogs
        state={state}
        reviewValid={reviewValid()}
        onActor={(value) => setState("actor", value)}
        onEvidence={(value) => setState("evidence", value)}
        onCriteria={(value) => setState("criteria", value)}
        onTitle={(value) => setState("title", value)}
        onCloseReview={() => setState("accept", undefined)}
        onCloseSave={() => setState("saveOpen", false)}
        onAccept={acceptMapping}
        onSave={() => void save()}
      />
    </section>
  )
}
