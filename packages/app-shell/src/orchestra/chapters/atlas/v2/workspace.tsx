import { createEffect, createMemo, createResource, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { readFileContent } from "@/context/file/read"
import { useAtlas } from "../atlas-context"
import { atlasHref } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import type { AtlasModel } from "../atlas-model"
import type { AtlasOutput, AtlasSnapshot } from "../atlas-types"
import type { AtlasViewProps } from "../views"
import { AtlasExplorer } from "./explorer"
import { AtlasOwnershipDocument } from "./ownership-document"
import { AtlasReadAnswer } from "./read-answer"
import { FactList, ReadContext } from "./read-context"
import { AtlasFactDetail } from "./fact-detail"
import { createWorkspaceModel, nativeOwnershipDocument } from "./model"
import { enterScope, investigationHref, investigationState, prepareContext, selectObject } from "./state"
import type { AtlasReadAnswerProps, AtlasReadMode, AtlasReadView, AtlasSourceReference } from "./types"
import "./workspace.css"

const MODES: readonly AtlasReadMode[] = ["facts", "dependents"]

export default function AtlasWorkspace(props: AtlasViewProps & { active?: boolean }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sdk = useSDK()
  const model = createMemo(() => createWorkspaceModel(props.model, language.t))
  const context = createMemo(() => investigationState(props.route))
  const spatial = createMemo(() => model()?.spatial(context().scope))
  const ownId = () => props.route.query.own ?? context().scope
  const ownScope = () => (props.route.view === "ownership" ? ownId() : undefined)
  const ownRequest = createMemo(() => {
    const scope = ownScope()
    return scope && model()?.nodes.has(scope) ? `${model()?.manifest.manifestId}\0${scope}` : undefined
  })
  const readOwn = async (key: string) => {
    const scope = key.slice(key.indexOf("\0") + 1)
    const result = await atlas.controller.own(scope === "." ? "" : scope)
    if (!result || result.state !== "ok" || result.readRefusal) {
      const error = new Error(language.t("orchestra.atlas.workspace.ownError"))
      console.error("Atlas ownership reading failed", error)
      throw error
    }
    return result
  }
  const [own, { refetch: refreshOwn }] = createResource(ownRequest, readOwn)
  const drafts = new Map<string, Exclude<AtlasOutput<"own">, { state: "empty" }>>()
  const preparationRequest = () => {
    if (!props.route.query.prepare) return
    const key = `${props.route.query.preparedRead ?? ""}\0${props.route.query.prepare}`
    return drafts.has(key) || props.route.query.preparedRead === model()?.manifest.manifestId ? key : undefined
  }
  const [preparation, { refetch: refreshPreparation }] = createResource(preparationRequest, async (key) => {
    const retained = drafts.get(key)
    if (retained) return retained
    const result = await readOwn(key)
    drafts.set(key, result)
    return result
  })
  const [view, setView] = createStore({
    query: { mode: "facts" as AtlasReadMode, scopeId: context().scope, text: props.route.query.queryText ?? "" },
    status: "idle" as AtlasReadAnswerProps["status"],
    result: undefined as AtlasReadAnswerProps["result"],
    queryError: undefined as string | undefined,
    readSource: false,
  })
  const reading = {
    sequence: 0,
    resultModel: undefined as AtlasModel | undefined,
    factModel: undefined as AtlasModel | undefined,
  }
  const manifests = new Map<string, NonNullable<AtlasSnapshot["readManifest"]>>()
  const focus = {
    opener: undefined as HTMLElement | undefined,
    heading: undefined as HTMLElement | undefined,
    restore: false,
  }
  onCleanup(() => {
    reading.sequence++
  })
  createEffect(() => {
    const manifest = model()?.manifest
    if (!manifest) return
    manifests.set(manifest.manifestId, manifest)
    if (manifests.size > 8) manifests.delete(manifests.keys().next().value!)
  })
  const routeQueryScope = createMemo(() => props.route.query.queryScope ?? context().scope)
  const routeQueryMode = createMemo(() => props.route.query.mode)
  const routeQueryText = createMemo(() => props.route.query.queryText ?? "")
  createEffect(() => setView("query", "scopeId", routeQueryScope()))
  createEffect(() => setView("query", "text", routeQueryText()))
  createEffect(() => {
    const mode = routeQueryMode()
    if (MODES.includes(mode as AtlasReadMode)) setView("query", "mode", mode as AtlasReadMode)
  })
  createEffect(() => {
    if (props.active === false) return
    atlas.crumbs([
      language.t(
        props.route.view === "ownership"
          ? "orchestra.atlas.v2.ownership"
          : props.route.view === "queries"
            ? "orchestra.atlas.v2.queries"
            : props.route.view === "facts"
              ? "orchestra.atlas.workspace.facts"
              : "orchestra.atlas.v2.explore",
      ),
      ...(context().scope === "." ? [] : [context().scope]),
    ])
  })
  const selectedFactModel = () => {
    const id = props.route.query.factRead
    if (reading.factModel && reading.factModel.R.readManifest?.manifestId === id) return reading.factModel
    return !id || id === props.model.R.readManifest?.manifestId ? props.model : undefined
  }
  const selectedFact = () => (props.route.query.fact ? selectedFactModel()?.byKey[props.route.query.fact] : undefined)
  const selectedSource = (): AtlasSourceReference | undefined => {
    const query = props.route.query
    if (!query.source) return
    const kind = ["code", "knowledge", "ownership", "policy", "manifest"].find((value) => value === query.sourceKind)
    return {
      id: query.source,
      label: query.sourceLabel ?? query.sourcePath ?? query.source,
      path: query.sourcePath,
      revision: query.sourceRevision,
      manifestId: query.sourceRead,
      kind: kind as AtlasSourceReference["kind"],
    }
  }
  const selectedManifest = () => manifests.get(selectedSource()?.manifestId ?? "")
  const preparationOpen = () => props.route.query.preparationOpen === "1" && !!props.route.query.prepare
  const panel = () => !!props.route.query.fact || !!selectedSource() || preparationOpen()
  createEffect(() => {
    const open = panel()
    if (open) return queueMicrotask(() => focus.heading?.focus({ preventScroll: true }))
    if (!focus.restore) return
    focus.restore = false
    queueMicrotask(() => {
      const selected = document.querySelector<HTMLElement>(
        `[data-atlas-experience="2"] [data-node-id="${CSS.escape(context().selectedId ?? "")}"] .atv-node-select`,
      )
      const element = focus.opener?.isConnected ? focus.opener : selected
      element?.focus({ preventScroll: true })
    })
  })
  const sourceRequest = () => (view.readSource && selectedSource()?.path ? selectedSource()!.path : undefined)
  const [sourceFile, { refetch: refreshSource }] = createResource(sourceRequest, async (path) => {
    try {
      return await readFileContent(sdk(), path)
    } catch (error) {
      console.error("Atlas source reading failed", error)
      throw error
    }
  })
  const openFact = (key: string, observed = props.model) => {
    if (!panel() && document.activeElement instanceof HTMLElement) focus.opener = document.activeElement
    reading.factModel = observed
    atlas.setQuery({
      fact: key,
      factRead: observed.R.readManifest?.manifestId,
      source: undefined,
      preparationOpen: undefined,
    })
  }
  const openSource = (source: AtlasSourceReference) => {
    if (!panel() && document.activeElement instanceof HTMLElement) focus.opener = document.activeElement
    setView("readSource", false)
    atlas.setQuery({
      source: source.id,
      sourceLabel: source.label,
      sourcePath: source.path,
      sourceRevision: source.revision,
      sourceRead: source.manifestId,
      sourceKind: source.kind,
      fact: undefined,
      preparationOpen: undefined,
    })
  }
  const closePanel = () => {
    focus.restore = true
    atlas.setQuery({
      source: undefined,
      sourceLabel: undefined,
      sourcePath: undefined,
      sourceRevision: undefined,
      sourceRead: undefined,
      sourceKind: undefined,
      fact: undefined,
      factRead: undefined,
      preparationOpen: undefined,
    })
  }
  const back = () => atlas.go(investigationHref(props.route, "explore"))
  const openOwnership = (id: string) => atlas.go(investigationHref(props.route, "ownership", { own: id }))
  const prepare = () => {
    if (!panel() && document.activeElement instanceof HTMLElement) focus.opener = document.activeElement
    atlas.go(prepareContext(props.route, model()?.manifest.manifestId))
  }
  const ask = (id: string, mode: AtlasReadMode = "facts") =>
    atlas.go(
      investigationHref(props.route, "queries", {
        queryScope: id,
        mode,
        ...(mode === "dependents" ? { impact: id } : {}),
      }),
    )
  const currentDocument = createMemo(() => {
    const result = own()
    if (result?.scope !== (ownId() === "." ? "" : ownId())) return
    return nativeOwnershipDocument(result, props.model)
  })
  const ownRead = (): AtlasReadView => ({
    consistency: "unknown",
    coverage: { classification: "unknown", summary: language.t("orchestra.atlas.workspace.ownUnbound"), details: [] },
    sources: currentDocument()?.source ? [currentDocument()!.source!] : [],
  })

  async function runQuery() {
    const active = model()
    const query = { ...view.query }
    const observed = props.model
    const scope = active?.nodes.get(query.scopeId)
    if (!active || !scope) return setView({ status: "unavailable", result: undefined })
    const sequence = ++reading.sequence
    setView({ status: "loading", queryError: undefined })
    try {
      if (query.mode === "dependents") {
        const result = active.consumers(scope.id)
        reading.resultModel = observed
        setView({
          status: "ready",
          result: {
            scope,
            mode: query.mode,
            question: query.text,
            summary: language.t("orchestra.atlas.workspace.consumerSummary", { count: result.inclusions.length }),
            facts: [],
            objects: result.inclusions.map((row) => row.node),
            paths: result.inclusions.map((row) => ({ objectId: row.node.id, path: row.path })),
            read: result.read,
          },
        })
        return
      }
      if (!active.knowledgeAvailable && !active.facts.has(scope.id))
        return setView({ status: "unavailable", queryError: language.t("orchestra.atlas.v2.facts.unavailable") })
      const facts = (active.facts.get(scope.id) ?? []).filter((fact) =>
        `${fact.claim} ${fact.file}`.toLocaleLowerCase().includes(query.text.trim().toLocaleLowerCase()),
      )
      reading.resultModel = observed
      setView({
        status: "ready",
        result: {
          scope,
          mode: "facts",
          question: query.text,
          summary: language.t("orchestra.atlas.workspace.querySummary", { count: facts.length }),
          facts,
          objects: [],
          read: active.read(facts.length),
        },
      })
    } catch (error) {
      if (sequence !== reading.sequence) return
      console.error("Atlas structured reading failed", error)
      setView({ status: "error", queryError: language.t("orchestra.atlas.workspace.queryError") })
    }
  }

  return (
    <Show
      when={model()}
      fallback={
        <section class="atw-unavailable" role="status">
          <Icon name="atlas" />
          <h1>{language.t("orchestra.atlas.v2.explore")}</h1>
          <p>{language.t("orchestra.atlas.workspace.noCatalog")}</p>
          <Btn
            label={language.t("orchestra.atlas.workspace.legacy")}
            onClick={() => atlas.go(atlasHref("explore", "", { experience: "1" }))}
          />
        </section>
      }
    >
      {(current) => (
        <div class="atw-workspace" data-atlas-experience="2" data-manifest-id={current().manifest.manifestId}>
          <header class="atw-investigation-bar">
            <div class="atw-project">
              <Icon name="atlas" />
              <strong>{props.model.R.project}</strong>
              <span class="atw-divider" />
              <code title={current().manifest.code?.revision ?? undefined}>
                {current().manifest.code?.revision?.slice(0, 8) ?? language.t("orchestra.atlas.workspace.unknown")}
              </code>
            </div>
            <div class="atw-target">
              <span>{language.t("orchestra.atlas.v2.prepare.target")}</span>
              <code>{context().preparationTarget === "." ? props.model.R.project : context().preparationTarget}</code>
            </div>
            <Btn
              label={language.t(
                props.route.query.prepare
                  ? "orchestra.atlas.workspace.preparationReopen"
                  : "orchestra.atlas.v2.prepare",
              )}
              icon="stack"
              primary
              disabled={!current().nodes.has(context().preparationTarget)}
              onClick={prepare}
            />
          </header>
          <div class="atw-layout" classList={{ "has-panel": panel() }}>
            <div class="atw-content">
              <Switch
                fallback={
                  <section class="atw-unavailable" role="status">
                    <p>{language.t("orchestra.atlas.workspace.unavailableScope")}</p>
                    <Btn
                      label={language.t("orchestra.atlas.workspace.repository")}
                      onClick={() => atlas.go(enterScope(props.route, "."))}
                    />
                  </section>
                }
              >
                <Match when={props.route.view === "ownership" && current().spatial(ownId())}>
                  {(owned) => (
                    <>
                      <Show when={own.error}>
                        <p class="atw-error" role="alert">
                          {language.t("orchestra.atlas.workspace.ownError")}
                          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshOwn()} />
                        </p>
                      </Show>
                      <Show when={own.loading}>
                        <p class="atw-status" role="status">
                          {language.t("orchestra.atlas.v2.read.loading")}
                        </p>
                      </Show>
                      <AtlasOwnershipDocument
                        scope={owned().scope}
                        {...current().ownership(ownId())}
                        document={currentDocument()}
                        publication={{ state: "unknown" }}
                        delivery={{ state: "unknown" }}
                        consumers={owned().consumers}
                        dependencies={owned().dependencies}
                        read={ownRead()}
                        onBack={() => back()}
                        onOpenFact={openFact}
                        onOpenSource={openSource}
                        onSelect={(id) => atlas.go(investigationHref(props.route, "explore", { object: id }))}
                      />
                    </>
                  )}
                </Match>
                <Match when={props.route.view === "queries"}>
                  <Show
                    when={view.result?.read.manifestId && view.result.read.manifestId !== current().manifest.manifestId}
                  >
                    <p class="atw-status">{language.t("orchestra.atlas.workspace.resultChanged")}</p>
                  </Show>
                  <AtlasReadAnswer
                    scopes={[...current().nodes.values()].filter(
                      (node) =>
                        node.id === "." ||
                        node.id === view.query.scopeId ||
                        node.id === context().scope ||
                        (node.kind !== "file" && node.path.split("/").length <= 2),
                    )}
                    query={view.query}
                    availableModes={MODES}
                    status={view.status}
                    error={view.queryError}
                    result={view.result}
                    onChangeQuery={(patch) => {
                      setView("query", patch)
                      atlas.setQuery(
                        { queryScope: view.query.scopeId, mode: view.query.mode, queryText: view.query.text },
                        true,
                      )
                    }}
                    onRun={() => void runQuery()}
                    onOpenFact={(key) => openFact(key, reading.resultModel ?? props.model)}
                    onSelect={(id) => atlas.go(investigationHref(props.route, "explore", { object: id }))}
                    onOpenSource={openSource}
                  />
                </Match>
                <Match when={props.route.view === "facts" && spatial()}>
                  <section class="atlas-v2 atw-facts" data-atlas-v2="facts">
                    <header class="atw-page-heading">
                      <span class="atw-eyebrow">
                        {context().scope === "." ? props.model.R.project : context().scope}
                      </span>
                      <h1>{language.t("orchestra.atlas.workspace.facts")}</h1>
                      <p>{language.t("orchestra.atlas.workspace.factsDescription")}</p>
                    </header>
                    <FactList facts={current().detail(context().scope)?.facts} onOpen={openFact} />
                    <ReadContext
                      read={current().read(current().facts.get(context().scope)?.length ?? 0)}
                      onOpenSource={openSource}
                    />
                  </section>
                </Match>
                <Match when={spatial()}>
                  {(space) => (
                    <AtlasExplorer
                      {...space()}
                      selection={panel() ? undefined : current().detail(context().selectedId ?? "")}
                      loading={atlas.controller.state.loading}
                      error={atlas.controller.state.error}
                      preparationTarget={current().nodes.get(context().preparationTarget)}
                      impactOrigin={current().nodes.get(context().impactOrigin ?? "")}
                      filter={props.route.query.mapFilter ?? ""}
                      presentation={props.route.query.mapMode === "list" ? "list" : "map"}
                      onChangeFilter={(filter) => atlas.setQuery({ mapFilter: filter }, true)}
                      onChangePresentation={(presentation) => atlas.setQuery({ mapMode: presentation })}
                      onSelect={(id) => atlas.go(selectObject(props.route, id))}
                      onDrill={(id) => atlas.go(enterScope(props.route, id))}
                      onClearSelection={() => atlas.go(selectObject(props.route, undefined))}
                      onBack={
                        space().breadcrumbs.length > 1
                          ? () =>
                              atlas.go(enterScope(props.route, space().breadcrumbs[space().breadcrumbs.length - 2].id))
                          : undefined
                      }
                      onRetry={atlas.refresh}
                      onOpenFact={openFact}
                      onOpenOwnership={openOwnership}
                      onOpenSource={openSource}
                      onPrepare={prepare}
                      onSetPreparationTarget={(id) => atlas.setQuery({ target: id })}
                      onInvestigateImpact={(id) => ask(id, "dependents")}
                      onAsk={(id) => ask(id)}
                    />
                  )}
                </Match>
              </Switch>
            </div>
            <Show when={panel()}>
              <aside
                class="atw-inspector"
                aria-label={language.t("orchestra.atlas.v2.inspector")}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return
                  event.preventDefault()
                  event.stopPropagation()
                  closePanel()
                }}
              >
                <header class="atw-panel-head">
                  <strong ref={(element) => (focus.heading = element)} tabindex="-1">
                    {language.t(
                      preparationOpen()
                        ? "orchestra.atlas.workspace.preparation"
                        : selectedFact()
                          ? "orchestra.atlas.workspace.facts"
                          : "orchestra.atlas.workspace.source",
                    )}
                  </strong>
                  <Btn icon="close" ariaLabel={language.t("orchestra.atlas.workspace.close")} onClick={closePanel} />
                </header>
                <div class="atw-panel-body">
                  <Show when={props.route.query.fact}>
                    <Show
                      when={selectedFact()}
                      fallback={<p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>}
                    >
                      {(fact) => (
                        <AtlasFactDetail
                          fact={fact()}
                          manifestId={props.route.query.factRead ?? current().manifest.manifestId}
                          onOpenSource={openSource}
                          onOpenObject={(id) => atlas.go(investigationHref(props.route, "explore", { object: id }))}
                        />
                      )}
                    </Show>
                  </Show>
                  <Show when={selectedSource()}>
                    {(source) => (
                      <>
                        <span class="atw-eyebrow">{language.t("orchestra.atlas.workspace.reference")}</span>
                        <h2 class="atw-source-title">{source().path?.split("/").at(-1) || source().label}</h2>
                        <Show when={source().path}>
                          <code class="atw-source-path" data-source-path>
                            {source().path}
                          </code>
                        </Show>
                        <dl class="atw-source-data atw-source-revision">
                          <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
                          <dd>
                            <code>{source().revision ?? language.t("orchestra.atlas.workspace.unknown")}</code>
                          </dd>
                        </dl>
                        <details class="atw-source-identity">
                          <summary>
                            {language.t("orchestra.atlas.v2.read.identity")}
                            <Icon name="chev" />
                          </summary>
                          <dl class="atw-source-data">
                            <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                            <dd>
                              <code>{source().manifestId ?? language.t("orchestra.atlas.workspace.unknown")}</code>
                            </dd>
                          </dl>
                          <Show when={source().kind === "manifest"}>
                            <Show
                              when={selectedManifest()}
                              fallback={
                                <p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>
                              }
                            >
                              {(manifest) => <pre class="atw-code">{JSON.stringify(manifest(), null, 2)}</pre>}
                            </Show>
                          </Show>
                        </details>
                        <Show when={source().path}>
                          <Btn
                            label={language.t("orchestra.atlas.workspace.readCurrent")}
                            icon="code"
                            onClick={() => setView("readSource", true)}
                          />
                        </Show>
                        <Show when={view.readSource}>
                          <h3>{language.t("orchestra.atlas.workspace.currentFile")}</h3>
                          <p class="atw-note">
                            {language.t("orchestra.atlas.workspace.currentFileNote", {
                              revision: source().revision ?? language.t("orchestra.atlas.workspace.unknown"),
                            })}
                          </p>
                          <Show when={sourceFile.loading}>
                            <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
                          </Show>
                          <Show when={sourceFile.error}>
                            <p class="atw-error" role="alert">
                              {language.t("orchestra.atlas.workspace.sourceError")}
                              <Btn
                                label={language.t("orchestra.atlas.v2.retry")}
                                onClick={() => void refreshSource()}
                              />
                            </p>
                          </Show>
                          <Show when={sourceFile()}>
                            {(file) =>
                              file().type === "text" ? (
                                <pre class="atw-code">{file().content}</pre>
                              ) : (
                                <p>{language.t("orchestra.atlas.workspace.binary")}</p>
                              )
                            }
                          </Show>
                        </Show>
                      </>
                    )}
                  </Show>
                  <Show when={preparationOpen() && props.route.query.prepare}>
                    {(target) => (
                      <>
                        <p class="atw-note">{language.t("orchestra.atlas.workspace.preparationDescription")}</p>
                        <h2>{target() === "." ? props.model.R.project : target()}</h2>
                        <p class="atw-note">{language.t("orchestra.atlas.workspace.preparationDraft")}</p>
                        <p class="atw-note">{language.t("orchestra.atlas.workspace.ownUnbound")}</p>
                        <Show when={!preparationRequest()}>
                          <p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>
                        </Show>
                        <Show when={props.route.query.preparedRead !== current().manifest.manifestId}>
                          <p class="atw-error">{language.t("orchestra.atlas.workspace.preparationChanged")}</p>
                          <Btn
                            label={language.t("orchestra.atlas.workspace.preparationRead")}
                            onClick={() => atlas.setQuery({ preparedRead: current().manifest.manifestId })}
                          />
                        </Show>
                        <Show when={preparation.loading}>
                          <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
                        </Show>
                        <Show when={preparation.error}>
                          <p class="atw-error" role="alert">
                            {language.t("orchestra.atlas.workspace.ownError")}
                            <Btn
                              label={language.t("orchestra.atlas.v2.retry")}
                              onClick={() => void refreshPreparation()}
                            />
                          </p>
                        </Show>
                        <Show when={preparation()}>
                          {(result) => (
                            <details class="atw-raw">
                              <summary>{language.t("orchestra.atlas.workspace.preparationRaw")}</summary>
                              <pre class="atw-code">{JSON.stringify(result().pack, null, 2)}</pre>
                            </details>
                          )}
                        </Show>
                        <p class="atw-limit">
                          <Icon name="lock" />
                          {language.t("orchestra.atlas.workspace.preparationHost")}
                        </p>
                        <Btn
                          label={language.t("orchestra.atlas.workspace.preparationDiscard")}
                          onClick={() => {
                            drafts.clear()
                            atlas.setQuery({ prepare: undefined, preparedRead: undefined, preparationOpen: undefined })
                          }}
                        />
                      </>
                    )}
                  </Show>
                </div>
              </aside>
            </Show>
          </div>
        </div>
      )}
    </Show>
  )
}
