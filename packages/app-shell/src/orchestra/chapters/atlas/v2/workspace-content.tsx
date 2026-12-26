import {
  createEffect,
  createMemo,
  For,
  Match,
  onCleanup,
  Show,
  Switch,
  type Accessor,
  type ComponentProps,
  type ParentProps,
  type Resource,
} from "solid-js"
import { useLanguage } from "../../../../context/language"
import type { AtlasHostPrepareInput } from "@orchestra/schema/atlas-host"
import type { AtlasReadManifest } from "@orchestra/schema/atlas-read"
import { useAtlas } from "../atlas-context"
import type { AtlasModel } from "../atlas-model"
import type { AtlasOutput } from "../atlas-types"
import { atlasExploreQuery } from "../atlas-route"
import type { AtlasViewProps } from "../views"
import { openAtlasSheet } from "../sheets/state"
import { Btn } from "../kit/controls"
import { AtlasExplorer } from "./explorer"
import { AtlasReadingLibrary } from "../reading/library"
import { AtlasHomeWorkspace } from "./home-workspace"
import { AtlasFlowWorkspace } from "./flow-workspace"
import { AtlasProposalWorkspace } from "./proposal-workspace"
import { AtlasImpactWorkspace } from "./impact-workspace"
import { AtlasScreenWorkspace } from "./screen-workspace"
import { AtlasOwnershipDocument } from "./ownership-document"
import { AtlasQueryWorkspace } from "./query-workspace"
import { AtlasKnowledgeLibrary } from "./knowledge-library"
import { AtlasReviewWorkspace } from "./review-workspace"
import { AtlasMemoryWorkspace, type AtlasResumeSelection } from "./memory-workspace"
import { AtlasActivityWorkspace } from "./activity-workspace"
import { AtlasOperationsWorkspace } from "./operations-workspace"
import { AtlasFactDetail } from "./fact-detail"
import type { ExplorerReaderState, ExplorerViewport } from "./exploration"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import type { createWorkspaceModel, nativeOwnershipDocument } from "./model"
import { enterScope, investigationHref, investigationState, replaceExplorerSelection, selectObject } from "./state"
import type { AtlasReadMode, AtlasReadView, AtlasSourceReference } from "./types"
import { atlasObjectLocation } from "./reading-location"

type Workspace = NonNullable<ReturnType<typeof createWorkspaceModel>>
type AtlasWorkspaceContentProps = AtlasViewProps & {
  active?: boolean
  current: Accessor<Workspace>
  context: Accessor<ReturnType<typeof investigationState>>
  spatial: Accessor<ReturnType<Workspace["spatial"]>>
  exploring: () => boolean
  surface: () => string
  ownId: () => string
  currentDocument: Accessor<ReturnType<typeof nativeOwnershipDocument>>
  ownRead: () => AtlasReadView
  panel: () => boolean
  own: Resource<Extract<AtlasOutput<"own">, { state: "ok" }>>
  hostActivity: Resource<Awaited<ReturnType<AtlasWorkspaceAPI["activity"]>>>
  preparation?: AtlasHostPrepareInput
  api: AtlasWorkspaceAPI
  viewportCache: Map<string, ExplorerViewport>
  readerStateCache: Map<string, ExplorerReaderState>
  onSelect: (id: string) => void
  originName?: string
  onReturnToOrigin: () => void
  onSearchRepository: (query: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenFact: (key: string, observed?: AtlasModel) => void
  onOpenQueryFact: ComponentProps<typeof AtlasQueryWorkspace>["onOpenFact"]
  onRead: (manifest: AtlasReadManifest) => void
  onOpenOperation: (id: string) => void
  onOpenOwnership: (id: string) => void
  onOpenSession: (id: string) => void
  onAsk: (id: string, mode?: AtlasReadMode) => void
  onPublishOwnership: () => void
  onResume: (selection: AtlasResumeSelection) => void
  onPrepare: () => void
  onRefreshOwn: () => void
  onRefreshHostActivity: () => void
  onBack: () => void
}

export function AtlasWorkspaceContent(props: AtlasWorkspaceContentProps) {
  const atlas = useAtlas()
  const language = useLanguage()
  const ownRefusal = () => (props.own.error || props.own.loading ? undefined : props.own()?.readRefusal)
  const selectedId = createMemo(() => (props.panel() ? undefined : (props.context().selectedId ?? "")))
  const selection = createMemo(() => {
    const id = selectedId()
    return id === undefined ? undefined : props.current().detail(id)
  })
  function bindPerspectives(nav: HTMLElement) {
    const reveal = () => {
      const selected = nav.querySelector<HTMLElement>(`[data-atlas-perspective="${props.surface()}"]`)
      if (!selected || !nav.clientWidth) return
      const bounds = nav.getBoundingClientRect()
      const item = selected.getBoundingClientRect()
      const left = bounds.left + nav.clientLeft
      const right = left + nav.clientWidth
      const distance = item.left < left ? item.left - left : item.right > right ? item.right - right : 0
      // Move only this horizontal strip. Deep links and resizes must not move
      // the reading position or take focus from the user's current control.
      if (distance) nav.scrollBy({ left: distance, behavior: "instant" })
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(nav)
    createEffect(() => {
      for (const button of nav.children) observer.observe(button)
      reveal()
    })
    onCleanup(() => observer.disconnect())
  }
  return (
    <div class="atw-content">
      <Show when={props.exploring() && props.surface() === "map" && props.originName}>
        <nav class="atw-origin-return" aria-label={language.t("orchestra.atlas.workspace.origin")}>
          <Btn
            icon="back"
            label={language.t("orchestra.atlas.workspace.returnTo", { name: props.originName ?? "" })}
            onClick={props.onReturnToOrigin}
          />
        </nav>
      </Show>
      <Show when={props.exploring()}>
        <nav
          ref={bindPerspectives}
          class="atw-perspectives"
          aria-label={language.t("orchestra.atlas.narrative.surfaceLabel")}
        >
          <For
            each={[
              "map",
              "knowledge",
              "screens",
              "flows",
              "changes",
              "proposals",
            ] as const}
          >
            {(id) => (
              <button
                type="button"
                data-atlas-perspective={id}
                aria-current={props.surface() === id ? "page" : undefined}
                onClick={() =>
                  atlas.go(
                    investigationHref(
                      props.route,
                      "explore",
                      id === "map"
                        ? atlasExploreQuery("map")
                        : id === "knowledge"
                          ? { surface: "knowledge", corpus: "genesis", view: undefined }
                          : { surface: id },
                    ),
                  )
                }
              >
                {language.t(`orchestra.atlas.narrative.surface.${id}`)}
              </button>
            )}
          </For>
        </nav>
      </Show>
      <Show when={props.exploring() && props.surface() === "knowledge"}>
        <AtlasReadingLibrary />
      </Show>
      <RetainedWorkspace active={props.active !== false && props.route.view === "overview"}>
        <AtlasHomeWorkspace
          onSelect={props.onSelect}
          active={props.active !== false && props.route.view === "overview"}
          model={props.model}
          route={props.route}
          workspace={props.current()}
          api={props.api}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.active !== false && props.route.view === "genesis"}>
        <AtlasOperationsWorkspace
          active={props.active !== false && props.route.view === "genesis"}
          model={props.model}
          route={props.route}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.active !== false && props.exploring() && props.surface() === "flows"}>
        <AtlasFlowWorkspace
          active={props.active !== false && props.exploring() && props.surface() === "flows"}
          route={props.route}
          workspace={props.current()}
          api={props.api}
          onSelect={props.onSelect}
          onOpenSource={props.onOpenSource}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.active !== false && props.exploring() && props.surface() === "proposals"}>
        <AtlasProposalWorkspace
          active={props.active !== false && props.exploring() && props.surface() === "proposals"}
          route={props.route}
          workspace={props.current()}
          api={props.api}
          onSelect={props.onSelect}
          onOpenSource={props.onOpenSource}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.active !== false && props.exploring() && props.surface() === "changes"}>
        <AtlasImpactWorkspace
          active={props.active !== false && props.exploring() && props.surface() === "changes"}
          route={props.route}
          workspace={props.current()}
          api={props.api}
          onSelect={props.onSelect}
          onOpenSource={props.onOpenSource}
          onOpenOperation={props.onOpenOperation}
          onRead={props.onRead}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.active !== false && props.exploring() && props.surface() === "screens"}>
        <AtlasScreenWorkspace
          active={props.active !== false && props.exploring() && props.surface() === "screens"}
          model={props.model}
          route={props.route}
          workspace={props.current()}
          api={props.api}
          onSelect={props.onSelect}
          onOpenSource={props.onOpenSource}
          onOwnership={props.onOpenOwnership}
          onQuery={props.onAsk}
        />
      </RetainedWorkspace>
      <RetainedWorkspace active={props.route.view === "queries" && props.active !== false}>
        <AtlasQueryWorkspace
          active={props.route.view === "queries" && props.active !== false}
          route={props.route}
          model={props.model}
          workspace={props.current()}
          api={props.api}
          onOpenFlow={(id) =>
            atlas.go(investigationHref(props.route, "explore", { surface: "flows", flow: id, step: undefined }))
          }
          onRead={(result) => props.onRead(result.manifest)}
          onOpenFact={props.onOpenQueryFact}
          onOpenSource={props.onOpenSource}
          onSelect={props.onSelect}
        />
      </RetainedWorkspace>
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
        <Match when={props.route.view === "ownership" && props.current().spatial(props.ownId())}>
          {(owned) => (
            <>
              <Show when={props.own.error}>
                <p class="atw-error" role="alert">
                  {language.t("orchestra.atlas.workspace.ownError")}
                  <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void props.onRefreshOwn()} />
                </p>
              </Show>
              <Show when={ownRefusal()}>
                {(refusal) => (
                  <p class="atw-error" role="status">
                    {language.t("orchestra.atlas.workspace.ownUnbound")} <code>{refusal()}</code>
                  </p>
                )}
              </Show>
              <AtlasOwnershipDocument
                onInspectImplementation={() => atlas.go(investigationHref(props.route, "explore", {
                  surface: "screens", screen: "orchestra:chapter:atlas", screenSection: "ownership", screenMap: undefined,
                  own: props.ownId(),
                }))}
                loading={props.own.loading}
                preparationOpen={props.panel() && props.route.query.preparationOpen === "1"}
                scope={owned().scope}
                contextTarget={{
                  id: props.context().preparationTarget,
                  title: props.current().nodes.get(props.context().preparationTarget)?.title ?? props.context().preparationTarget,
                }}
                onUseContextTarget={() => atlas.setQuery({ target: props.ownId() })}
                scopeControl={
                  <select
                    aria-label={language.t("orchestra.atlas.v2.scope")}
                    value={props.ownId()}
                    onChange={(event) => props.onOpenOwnership(event.currentTarget.value)}
                  >
                    <For each={owned().breadcrumbs}>
                      {(entry) => <option value={entry.id}>{entry.path === "." ? entry.title : entry.path.split("/").slice(-2).join("/")}</option>}
                    </For>
                    <For each={owned().inside}>
                      {(entry) => <option value={entry.id}>{entry.path.split("/").slice(-2).join("/")}</option>}
                    </For>
                  </select>
                }
                {...props.current().ownership(props.ownId())}
                onPublish={props.onPublishOwnership}
                onManage={
                  props.model.writable()
                    ? () =>
                        openAtlasSheet({
                          kind: "territory",
                          unit: props.ownId() === "." ? "(root)" : props.ownId(),
                          globs: [
                            props.ownId() === "."
                              ? "**"
                              : owned().scope.kind === "file"
                                ? props.ownId()
                                : `${props.ownId()}/**`,
                          ],
                        })
                    : undefined
                }
                document={props.currentDocument()}
                publication={{ state: "unknown" }}
                delivery={{ state: "unknown" }}
                consumers={owned().consumers}
                dependencies={owned().dependencies}
                read={props.ownRead()}
                onBack={() => props.onBack()}
                onOpenFact={props.onOpenFact}
                onOpenSource={props.onOpenSource}
                onSelect={props.onSelect}
              />
            </>
          )}
        </Match>
        <Match
          when={
            props.route.view === "queries" ||
            props.route.view === "overview" ||
            (props.exploring() && props.surface() !== "map")
          }
        >
          <></>
        </Match>
        <Match when={props.route.view === "facts"}>
          <AtlasKnowledgeLibrary
            model={props.model}
            route={props.route}
            onOpenFact={props.onOpenFact}
            onOpenSource={props.onOpenSource}
            onSelect={props.onSelect}
          />
        </Match>
        <Match when={props.route.view === "review"}>
          <AtlasReviewWorkspace
            model={props.model}
            route={props.route}
            onOpenFact={props.onOpenFact}
            onOpenSource={props.onOpenSource}
            onSelect={props.onSelect}
          />
        </Match>
        <Match when={props.route.view === "memory"}>
          <AtlasMemoryWorkspace
            preparation={props.preparation}
            onResume={props.onResume}
            model={props.model}
            route={props.route}
            onOpenSource={props.onOpenSource}
          />
        </Match>
        <Match when={props.route.view === "activity"}>
          <AtlasActivityWorkspace
            preparation={props.preparation}
            receipts={!props.hostActivity.error ? props.hostActivity.latest?.receipts : undefined}
            receiptsAvailable={!props.hostActivity.error && !!props.hostActivity.latest}
            loading={props.hostActivity.loading}
            error={props.hostActivity.error ? language.t("orchestra.atlas.host.activityError") : undefined}
            onRetry={() => void props.onRefreshHostActivity()}
            onOpenSession={props.onOpenSession}
            onOpenOperation={props.onOpenOperation}
            model={props.model}
            route={props.route}
            onOpenFact={props.onOpenFact}
            onOpenSource={props.onOpenSource}
          />
        </Match>
        <Match when={props.route.view === "genesis"}>{null}</Match>
        <Match when={props.route.view === "fact"}>
          <section class="atlas-v2 atk-page" data-atlas-v2="fact-page">
            <h1>{language.t("orchestra.atlas.workspace.facts")}</h1>
            <Show
              when={
                (!props.route.query.factRead || props.route.query.factRead === props.current().manifest.manifestId) &&
                props.model.byKey[props.route.param]
              }
              fallback={
                <div class="atk-collection">
                  <p class="atk-notice" role="status">
                    {language.t(
                      props.route.query.factRead && props.route.query.factRead !== props.current().manifest.manifestId
                        ? "orchestra.atlas.workspace.referenceMissing"
                        : "orchestra.atlas.fact.missing",
                    )}
                  </p>
                  <dl class="atw-source-data">
                    <dt>{language.t("orchestra.atlas.workspace.factIdentity")}</dt>
                    <dd><code>{props.route.param}</code></dd>
                    <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                    <dd><code>{props.route.query.factRead ?? props.current().manifest.manifestId}</code></dd>
                  </dl>
                  <Btn
                    label={language.t("orchestra.atlas.workspace.facts")}
                    onClick={() => atlas.go(investigationHref(props.route, "facts"))}
                  />
                </div>
              }
            >
              {(fact) => (
                <AtlasFactDetail
                  fact={fact()}
                  manifestId={props.current().manifest.manifestId}
                  objectLocation={atlasObjectLocation(
                    props.route.query.factRead ?? props.current().manifest.manifestId,
                    props.current().manifest.manifestId, props.current().nodes.has(fact().file),
                  )}
                  onOpenSource={props.onOpenSource}
                  onOpenFact={props.onOpenFact}
                  onOpenObject={(id) => {
                    if (atlasObjectLocation(props.route.query.factRead ?? props.current().manifest.manifestId, props.current().manifest.manifestId, props.current().nodes.has(id)) === "available")
                      props.onSelect(id)
                  }}
                />
              )}
            </Show>
          </section>
        </Match>
        <Match when={props.spatial()}>
          {(space) => (
            <AtlasExplorer
              {...space()}
              catalogNodes={[...props.current().nodes.values()]}
              catalogEdges={props.current().catalog.edges}
              getDetail={props.current().detail}
              viewportCache={props.viewportCache}
              readerStateCache={props.readerStateCache}
              relationSelection={props.route.query.relation}
              requestedObjectId={props.panel() ? undefined : props.route.query.object}
              onSelectRelation={(id) => atlas.setQuery(
                { relation: id, object: undefined }, replaceExplorerSelection(props.route, props.panel()),
              )}
              detailLevel={
                props.route.query.mapDetail === "overview"
                  ? "overview"
                  : props.route.query.mapDetail === "detail"
                    ? "detail"
                    : "standard"
              }
              onChangeDetailLevel={(level) => atlas.setQuery({ mapDetail: level }, true)}
              selection={selection()}
              loading={atlas.controller.state.loading}
              error={atlas.controller.state.error}
              preparationTarget={props.current().nodes.get(props.context().preparationTarget)}
              impactOrigin={props.current().nodes.get(props.context().impactOrigin ?? "")}
              filter={props.route.query.mapFilter ?? ""}
              presentation={props.route.query.mapMode === "list" ? "list" : "map"}
              onChangeFilter={(filter) => atlas.setQuery({ mapFilter: filter }, true)}
              onChangePresentation={(presentation) => atlas.setQuery({ mapMode: presentation }, true)}
              onSearchRepository={props.onSearchRepository}
              onSelect={(id) => atlas.go(selectObject(props.route, id), replaceExplorerSelection(props.route, props.panel()))}
              onDrill={(id) => atlas.go(enterScope(props.route, id))}
              onClearSelection={() => atlas.go(selectObject(props.route, undefined), true)}
              onBack={
                space().breadcrumbs.length > 1
                  ? () => atlas.go(enterScope(props.route, space().breadcrumbs[space().breadcrumbs.length - 2].id))
                  : undefined
              }
              onRetry={atlas.refresh}
              onOpenFact={props.onOpenFact}
              onOpenOwnership={props.onOpenOwnership}
              onOpenSource={props.onOpenSource}
              onPrepare={props.onPrepare}
              onSetPreparationTarget={(id) => atlas.setQuery({ target: id })}
              onInvestigateImpact={(id) => props.onAsk(id, "dependents")}
              onAsk={(id) => props.onAsk(id)}
            />
          )}
        </Match>
      </Switch>
    </div>
  )
}

// Defer never-visited surfaces, then retain their state when navigation hides them.
function RetainedWorkspace(props: ParentProps<{ active: boolean }>) {
  const mounted = createMemo<boolean>((previous) => previous || props.active, false)
  return <Show when={mounted()}>{props.children}</Show>
}
