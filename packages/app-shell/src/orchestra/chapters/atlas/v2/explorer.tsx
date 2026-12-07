import { createEffect, createMemo, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { ExplorerNodeCard, type ExplorerNodePort } from "./explorer-node-card"
import { allocateExplorerWireStyles, explorerWireStyle } from "./exploration-wire"
import { ExplorerObjectInspector } from "./exploration-inspector"
import { AtlasIdentityValue } from "./exploration-identity"
import { ExplorerObjectRelations, ExplorerPagination, ExplorerRelations } from "./exploration-relations"
import { createExplorerMap } from "./exploration-map"
import { EXPLORER_DETAIL_LEVELS, explorerPage, projectExplorerRelations, searchExplorerNodes } from "./exploration"
import { NodeKind, nodeIcon, ReadContext, RelationCoverage, SourceLink } from "./read-context"
import type { AtlasExplorerNode, AtlasExplorerProps } from "./types"
import type { ExplorerDetailLevel, ExplorerIntegration, ExplorerLane, ExplorerReaderState } from "./exploration"
import "./atlas-v2.css"
import "./exploration.css"
import "./explorer-map.css"

export { ExplorerNodeCard } from "./explorer-node-card"
export type AtlasExplorerInput = AtlasExplorerProps & ExplorerIntegration

export function AtlasExplorer(props: AtlasExplorerInput) {
  const language = useLanguage()
  const markerId = `atlas-arrow-${createUniqueId()}`
  const searchScopeId = `atlas-search-scope-${createUniqueId()}`
  const unavailableHeadingId = `atlas-unavailable-object-${createUniqueId()}`
  let relationOpener: HTMLElement | SVGElement | undefined
  let relationButton: HTMLButtonElement | undefined
  const readingStates = props.readerStateCache ?? new Map<string, ExplorerReaderState>()
  const [view, setView] = createStore({
    filter: "",
    presentation: "map" as "map" | "list",
    detailLevel: "standard" as ExplorerDetailLevel,
    relation: undefined as string | undefined,
    pages: { consumers: 0, inside: 0, dependencies: 0 },
    searchPage: 0,
    activeNode: undefined as string | undefined,
    focusKey: undefined as string | undefined,
    relationCandidates: [] as string[],
  })
  // Selecting an object replaces the route query without changing its search.
  // Keep result identities stable so the focused row survives that navigation.
  const filter = createMemo(() => props.filter ?? view.filter)
  const presentation = () => props.presentation ?? view.presentation
  const detailLevel = () => props.detailLevel ?? view.detailLevel
  const selectedRelation = () => (props.onSelectRelation ? props.relationSelection : view.relation)
  const visible = createMemo(() => [...props.consumers, ...props.inside, ...props.dependencies])
  const nodes = createMemo(
    () => new Map([...(props.catalogNodes ?? []), props.scope, ...visible()].map((node) => [node.id, node])),
  )
  const projection = createMemo(() =>
    projectExplorerRelations(props.scope.id, visible(), props.edges, props.catalogEdges),
  )
  const relations = () => projection().relations
  const wireOrigins = createMemo(() => new Set(relations().filter((edge) => edge.relation === "depends-on").map((edge) => edge.from)))
  const wireStyles = createMemo(() => allocateExplorerWireStyles([...wireOrigins()]))
  const selectedEdge = createMemo(() => relations().find((edge) => edge.id === selectedRelation()))
  const selectedNode = () => props.requestedObjectId ?? view.activeNode ?? props.selection?.node.id
  const unavailableObject = createMemo(() => {
    const id = props.requestedObjectId
    if (!id || props.selection || selectedRelation() || props.loading || props.error || props.getDetail?.(id)) return
    return id
  })
  const inspecting = () => !!props.selection || !!selectedRelation() || !!unavailableObject()
  const mapNodes = createMemo(() => {
    const candidates = (["inside", "consumers", "dependencies"] as const).flatMap((name) =>
      explorerPage(props[name], view.pages[name]).items.map((node) => ({ node, id: node.id, lane: name })),
    )
    // A cyclic dependency may appear at both boundaries; one object keeps one position in the map.
    return candidates.filter((item, index) => candidates.findIndex((other) => other.id === item.id) === index)
  })
  createEffect(() => {
    props.scope.id
    setView("activeNode", undefined)
    setView("focusKey", undefined)
  })
  createEffect(() => {
    const id = props.requestedObjectId ?? props.selection?.node.id
    if (id) setView("activeNode", id)
  })
  const searching = () => !!filter().trim()
  const search = createMemo(() => searchExplorerNodes(props.catalogNodes ?? visible(), props.scope.id, filter()))
  const searchPage = createMemo(() => explorerPage(search(), view.searchPage, 12))
  const ambiguousTitles = createMemo(() => {
    const counts = new Map<string, number>()
    const items = searching() ? search().map((item) => item.node) : mapNodes().map((item) => item.node)
    for (const node of items) counts.set(node.title, (counts.get(node.title) ?? 0) + 1)
    return new Set([...counts].filter(([, count]) => count > 1).map(([title]) => title))
  })
  const searchIdentity = createMemo(() => `${props.scope.id}\0${filter()}`)
  const focusItems = createMemo(() => searching()
    ? searchPage().items.map((item) => ({ id: item.node.id, key: `search\0${item.node.id}` }))
    : presentation() === "map" ? mapNodes().map((item) => ({ id: item.id, key: item.id }))
    : (["inside", "consumers", "dependencies"] as const).flatMap((name) =>
      explorerPage(props[name], view.pages[name]).items.map((node) => ({ id: node.id, key: `${name}\0${node.id}` }))))
  const focusKey = () => focusItems().find((item) => item.key === view.focusKey)?.key
    ?? focusItems().find((item) => item.id === selectedNode())?.key ?? focusItems()[0]?.key
  createEffect(() => {
    searchIdentity()
    setView("searchPage", 0)
  })
  const target = () => props.preparationTarget ?? props.scope
  const paginatedLanes = createMemo(() => (["consumers", "inside", "dependencies"] as const)
    .filter((name) => explorerPage(props[name], view.pages[name]).last > 0))
  const boundaries = () =>
    props.consumers.length
      ? props.dependencies.length
        ? "both"
        : "consumers"
      : props.dependencies.length
        ? "dependencies"
        : "none"
  const map = createExplorerMap({
    scope: () => props.scope.id,
    revision: () => props.read.revision,
    selection: selectedNode,
    nodes: mapNodes,
    inspecting,
    selectedRelation,
    presentation,
    detailLevel,
    relations,
    pages: () => view.pages,
    onRestorePages: (pages) => setView("pages", pages),
    onRestoreSelection: (id) => setView("activeNode", id),
    onRestoreDetail: (level) => {
      if (level === detailLevel()) return
      props.onChangeDetailLevel ? props.onChangeDetailLevel(level) : setView("detailLevel", level)
    },
    onClearSelection: props.onClearSelection,
    viewportCache: props.viewportCache,
  })
  const nodePorts = createMemo(() => {
    const positions = new Map(map.view.positions.map((node) => [node.id, node]))
    const ports = new Map<string, ExplorerNodePort[]>()
    map.view.paths.forEach((edge) => {
      const endpoints = [
        { id: edge.from, point: edge.start, outgoing: true },
        { id: edge.to, point: edge.end, outgoing: false },
      ]
      endpoints.forEach(({ id, point, outgoing }) => {
        const node = positions.get(id)
        if (!node) return
        const port = { x: point.x - node.x, y: point.y - node.y, outgoing }
        const existing = ports.get(id) ?? []
        const same = existing.find((item) => item.x === port.x && item.y === port.y)
        // Coincident in/out ports remain one mark; the outgoing source cue wins.
        if (same) same.outgoing ||= outgoing
        else existing.push(port)
        ports.set(id, existing)
      })
    })
    return ports
  })
  const zoomPercent = () => map.view.camera.k < 0.01 ? Math.round(map.view.camera.k * 1000) / 10 : Math.round(map.view.camera.k * 100)
  const exclusiveReading = () => map.view.narrow && inspecting()
  const explorerReturnLabel = () => language.t(searching()
    ? "orchestra.atlas.exploration.reader.returnResults"
    : presentation() === "list" ? "orchestra.atlas.exploration.reader.returnList"
      : "orchestra.atlas.exploration.reader.returnMap")
  const returnLabel = () => exclusiveReading() ? explorerReturnLabel() : undefined
  const readingKey = (id: string) => JSON.stringify([props.read.manifestId, props.read.revision, id])
  createEffect(() => {
    if (unavailableObject()) map.focusInspector()
  })

  function saveReadingState(state: ExplorerReaderState, id: string, revision?: string, manifestId?: string) {
    readingStates.set(JSON.stringify([manifestId, revision, id]), state)
    if (readingStates.size > 80) readingStates.delete(readingStates.keys().next().value!)
  }

  function changeFilter(value: string) {
    if (!searching()) map.remember()
    if (!value.trim()) map.restoreViewport()
    props.onChangeFilter ? props.onChangeFilter(value) : setView("filter", value)
  }

  function changePresentation(value: "map" | "list") {
    map.remember()
    props.onChangePresentation ? props.onChangePresentation(value) : setView("presentation", value)
  }

  function changeDetail(level: ExplorerDetailLevel) {
    map.preserveViewport()
    props.onChangeDetailLevel ? props.onChangeDetailLevel(level) : setView("detailLevel", level)
  }

  function selectRelation(id: string | undefined, keyboard = false, candidates: string[] = []) {
    if (id && !selectedRelation()) {
      const element = document.activeElement
      if (element instanceof HTMLElement || element instanceof SVGElement) relationOpener = element
    }
    setView("relationCandidates", candidates)
    props.onSelectRelation ? props.onSelectRelation(id) : setView("relation", id)
    if (id) keyboard ? map.focusInspector() : map.focusStackedInspector()
  }

  function selectWire(id: string, event: MouseEvent) {
    // Crossing hit corridors are ambiguous. Let the reader name each real
    // relation instead of silently choosing whichever SVG path was painted last.
    const candidates = [...new Set(document.elementsFromPoint(event.clientX, event.clientY)
      .map((element) => element.closest<SVGElement>(".atv-connectors [data-relation-id]")?.dataset.relationId)
      .filter((candidate): candidate is string => !!candidate))]
    selectRelation(candidates.length > 1 ? "all" : id, false, candidates.length > 1 ? candidates : [])
  }

  function closeRelation() {
    selectRelation(undefined)
    queueMicrotask(() => {
      if (props.selection) return map.focusInspector()
      // SVG wires are supplementary pointer targets, outside the Tab order.
      // Return to the map's keyboard entry instead of a transient wire group.
      if (relationOpener instanceof SVGElement && relationOpener.closest(".atv-connectors"))
        return map.restoreExplorerFocus()
      if (relationOpener?.isConnected) {
        return map.restoreExplorerFocus(relationOpener)
      }
      map.restoreExplorerFocus(relationButton)
    })
  }

  function selectNode(id: string) {
    setView("activeNode", id)
    if (!props.onSelectRelation) setView("relation", undefined)
    props.onSelect(id)
    map.focusStackedInspector()
  }

  function inspectCanvasNode(id: string) {
    selectNode(id)
    map.focusInspector()
  }

  function drill(id: string) {
    map.remember()
    setView("activeNode", undefined)
    if (!props.onSelectRelation) setView("relation", undefined)
    props.onDrill(id)
  }

  function relationLabel(id: string) {
    const edge = relations().find((edge) => edge.id === id)
    return edge
      ? language.t("orchestra.atlas.exploration.relations.inspect", {
          from: nodes().get(edge.from)?.title ?? edge.from,
          to: nodes().get(edge.to)?.title ?? edge.to,
        })
      : language.t("orchestra.atlas.exploration.relations.title")
  }

  function lane(name: ExplorerLane, items: readonly AtlasExplorerNode[]) {
    const page = () => explorerPage(items, view.pages[name])
    const title = () =>
      language.t(
        name === "consumers"
          ? "orchestra.atlas.v2.consumers"
          : name === "inside"
            ? "orchestra.atlas.v2.inside"
            : "orchestra.atlas.v2.dependencies",
      )
    return (
      <section class={`atv-lane atv-lane-${name}`} aria-label={title()}>
        <Show when={name !== "inside"}>
          <header class="atv-lane-heading">
            <div>
              <h2>{title()}</h2>
              <span>{items.length}</span>
            </div>
            <p>
              {language.t(
                name === "consumers"
                  ? "orchestra.atlas.v2.consumers.description"
                  : "orchestra.atlas.v2.dependencies.description",
              )}
            </p>
          </header>
        </Show>
        <div class="atv-lane-nodes" ref={(element) => map.registerLane(name, element)} onScroll={map.onScroll}>
          <For
            each={page().items}
            fallback={
              <p class="atv-lane-empty">
                {language.t(
                  name === "consumers"
                    ? "orchestra.atlas.v2.noConsumers"
                    : name === "inside"
                      ? "orchestra.atlas.v2.noChildren"
                      : "orchestra.atlas.v2.noDependencies",
                )}
              </p>
            }
          >
            {(node) => (
              <ExplorerNodeCard
                node={node}
                scopePath={props.scope.path || props.scope.id}
                showPath={ambiguousTitles().has(node.title)}
                selected={selectedNode() === node.id}
                related={selectedEdge()?.from === node.id || selectedEdge()?.to === node.id}
                detailLevel={presentation() === "list" ? "standard" : detailLevel()}
                presentation={presentation()}
                owners={props.getDetail?.(node.id)?.owners}
                onSelect={selectNode}
                tabIndex={focusKey() === `${name}\0${node.id}` ? 0 : -1}
                onFocus={() => setView("focusKey", `${name}\0${node.id}`)}
                register={(element) => map.registerNode(name, node.id, element)}
              />
            )}
          </For>
        </div>
        <Show when={page().last > 0}>
          <ExplorerPagination
            page={page()}
            onChange={(next) => {
              setView("pages", name, next)
              map.startLane(name)
            }}
          />
        </Show>
      </section>
    )
  }

  const readerEntry = () => (
    <Show when={(props.selection || unavailableObject()) && !exclusiveReading()}>
      <button type="button" class="atv-reader-entry" onClick={map.focusInspector}>
        <Icon name="arrow" />
        {language.t("orchestra.atlas.exploration.reader.enter")}
      </button>
    </Show>
  )

  const searchResults = () => (
    <div class="atv-explorer-search" data-atlas-v2="explorer-search">
      <header role="status" aria-live="polite" aria-atomic="true">
        <h2>
          {language.plural("orchestra.atlas.exploration.search.results", search().length, { n: search().length })}
        </h2>
        <p>{language.t("orchestra.atlas.exploration.search.scope", { name: props.scope.title })}</p>
      </header>
      <div
        class="atv-explorer-search-results"
        onKeyDown={(event) => {
          if (!(event.target instanceof HTMLElement) || !event.target.classList.contains("atv-node-select")) return
          if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".atv-node-select")]
          const current = buttons.indexOf(event.target as HTMLButtonElement)
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? buttons.length - 1
                : current + (event.key === "ArrowUp" ? -1 : 1)
          if (!buttons[next]) return
          event.preventDefault()
          buttons[next].focus()
        }}
      >
        <For
          each={searchPage().items}
          fallback={
            <div class="atv-read-state">
              <Icon name="search" />
              <h2>{language.t("orchestra.atlas.v2.filter.empty")}</h2>
              <p>{language.t("orchestra.atlas.exploration.search.emptyHint")}</p>
            </div>
          }
        >
          {(result) => (
            <div class="atv-explorer-search-item">
              <ExplorerNodeCard
                node={result.node}
                scopePath={props.scope.path}
                showPath={ambiguousTitles().has(result.node.title)}
                selected={selectedNode() === result.node.id}
                detailLevel="detail"
                presentation="list"
                owners={props.getDetail?.(result.node.id)?.owners}
                onSelect={selectNode}
                tabIndex={focusKey() === `search\0${result.node.id}` ? 0 : -1}
                onFocus={() => setView("focusKey", `search\0${result.node.id}`)}
              />
              <Show when={result.matched === "purpose" && result.node.purpose}>
                {(purpose) => (
                  <div class="atv-explorer-search-proof">
                    <span>{language.t("orchestra.atlas.v2.purpose")}</span>
                    <SourceLink source={purpose().source} onOpen={props.onOpenSource} />
                  </div>
                )}
              </Show>
            </div>
          )}
        </For>
      </div>
      {readerEntry()}
      <Show when={searchPage().last > 0}>
        <ExplorerPagination page={searchPage()} onChange={(page) => setView("searchPage", page)} />
      </Show>
      <Show when={props.scope.id !== "." && props.onSearchRepository}>
        <button type="button" class="atv-search-repository" onClick={() => {
          map.remember()
          props.onSearchRepository?.(filter())
        }}>
          <Icon name="search" />
          {language.t("orchestra.atlas.exploration.search.repository")}
        </button>
      </Show>
    </div>
  )

  return (
    <div
      class="atlas-v2 atv-explorer"
      data-atlas-v2="explorer"
      data-detail-level={detailLevel()}
      data-presentation={presentation()}
      data-searching={searching() ? "true" : "false"}
      data-reading-layout={exclusiveReading() ? "exclusive" : "split"}
      ref={map.registerRoot}
      data-contained={map.view.contained ? "true" : "false"}
      style={{
        "--atv-viewport-height": `${Math.max(0, map.view.viewportHeight)}px`,
        "--atv-inspector-inset":
          map.view.inspectorInset === undefined ? undefined : `${map.view.inspectorInset}px`,
        "--atv-inspector-height":
          map.view.inspectorHeight === undefined ? undefined : `${map.view.inspectorHeight}px`,
      }}
    >
      <header class="atv-page-head">
        <div class="atv-page-heading">
          <nav class="atv-breadcrumb" aria-label={language.t("orchestra.atlas.v2.breadcrumb")}>
            <Show when={props.breadcrumbs.length > 2}>
              <details
                class="atv-breadcrumb-ancestors"
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !event.currentTarget.open) return
                  event.preventDefault()
                  event.stopPropagation()
                  event.currentTarget.open = false
                  event.currentTarget.querySelector("summary")?.focus({ preventScroll: true })
                }}
              >
                <summary
                  aria-label={language.t("orchestra.atlas.v2.breadcrumb")}
                  title={language.t("orchestra.atlas.v2.breadcrumb")}
                >
                  <span aria-hidden="true">…</span>
                  <Icon name="chev" />
                </summary>
                <div class="atv-breadcrumb-menu">
                  <For each={props.breadcrumbs.slice(0, -2)}>
                    {(node) => (
                      <button
                        type="button"
                        title={node.path || node.id}
                        onClick={(event) => {
                          const details = event.currentTarget.closest("details")
                          if (details) details.open = false
                          drill(node.id)
                        }}
                      >
                        {node.title}
                      </button>
                    )}
                  </For>
                </div>
              </details>
            </Show>
            <For each={props.breadcrumbs}>
              {(node, index) => (
                <span class="atv-breadcrumb-part" data-tail={index() >= props.breadcrumbs.length - 2 ? "true" : "false"}>
                  <Show when={index() > 0}>
                    <Icon name="arrow" />
                  </Show>
                  <Show when={node.id !== props.scope.id} fallback={<span aria-current="page">{node.title}</span>}>
                    <button type="button" onClick={() => drill(node.id)}>
                      {node.title}
                    </button>
                  </Show>
                </span>
              )}
            </For>
          </nav>
          <div class="atv-title-line">
            <span class="atv-page-icon">
              <Icon name={nodeIcon(props.scope)} />
            </span>
            <div>
              <h1 title={props.scope.path || props.scope.id}>{props.scope.title}</h1>
            </div>
          </div>
          <Show when={props.scope.purpose}>{(purpose) => <p class="atv-page-description">{purpose().text}</p>}</Show>
        </div>
        <div class="atv-preparation" data-preparation-target={target().id}>
          <span>
            {language.t("orchestra.atlas.v2.prepare.target")}
            <strong title={target().path}>{target().title}</strong>
          </span>
          <Btn
            label={language.t("orchestra.atlas.v2.prepare")}
            icon="stack"
            disabled={!props.onPrepare}
            tip={!props.onPrepare ? language.t("orchestra.atlas.v2.prepare.unavailable") : undefined}
            ariaLabel={language.t("orchestra.atlas.v2.prepare.for", { name: target().title })}
            onClick={() => props.onPrepare?.(target().id)}
          />
        </div>
      </header>
      <div class="atv-read-strip">
        <ReadContext read={props.read} onOpenSource={props.onOpenSource} compact />
        <Show when={props.impactOrigin}>
          {(origin) => (
            <div
              class="atv-impact-origin"
              data-impact-origin={origin().id}
              title={language.t("orchestra.atlas.v2.impact.fixed")}
            >
              <Icon name="relations" />
              <span>
                {language.t("orchestra.atlas.v2.impact.origin")}
                <button
                  type="button"
                  onClick={() => selectNode(origin().id)}
                  aria-label={language.t("orchestra.atlas.v2.inspect", { name: origin().title })}
                >
                  {origin().title}
                </button>
              </span>
            </div>
          )}
        </Show>
      </div>
      <div class="atv-workspace" classList={{ "has-inspector": inspecting() }}>
        <main class="atv-map-area" ref={map.registerMap} inert={exclusiveReading()} aria-hidden={exclusiveReading() ? "true" : undefined}>
          <div class="atv-map-toolbar">
            <div class="atv-toolbar-start">
              <Show when={props.onBack}>
                <Btn
                  icon="back"
                  ariaLabel={language.t("orchestra.atlas.v2.backScope")}
                  tip={language.t("orchestra.atlas.v2.backScope")}
                  onClick={() => {
                    map.remember()
                    props.onBack?.()
                  }}
                />
              </Show>
              <div class="atv-segmented" role="group" aria-label={language.t("orchestra.atlas.v2.presentation")}>
                <button type="button" aria-pressed={presentation() === "map"} onClick={() => changePresentation("map")}>
                  <Icon name="graph" />
                  {language.t("orchestra.atlas.v2.map")}
                </button>
                <button
                  type="button"
                  aria-pressed={presentation() === "list"}
                  onClick={() => changePresentation("list")}
                >
                  <Icon name="list" />
                  {language.t("orchestra.atlas.v2.list")}
                </button>
              </div>
            </div>
            <div class="atv-search-field">
            <label class="atv-search">
              <Icon name="search" />
              <input
                type="search"
                aria-label={language.t("orchestra.atlas.exploration.search.inScope", { name: props.scope.title })}
                aria-describedby={searchScopeId}
                placeholder={language.t("orchestra.atlas.exploration.search.inScope", { name: props.scope.title })}
                value={filter()}
                onInput={(event) => changeFilter(event.currentTarget.value)}
              />
              <Show when={filter()}>
                <button
                  type="button"
                  aria-label={language.t("orchestra.atlas.v2.filter.clear")}
                  onClick={() => changeFilter("")}
                >
                  <Icon name="close" />
                </button>
              </Show>
            </label>
            <p class="atv-search-scope" id={searchScopeId}>
              {language.t("orchestra.atlas.exploration.search.fields", { name: props.scope.id === "." ? props.scope.title : props.scope.path || props.scope.id })}
            </p>
            </div>
            <Show when={!searching()}>
              <div class="atv-explorer-controls">
                <Show when={presentation() === "map"}>
                  <details class="atv-map-options" onKeyDown={(event) => {
                    if (event.key !== "Escape") return
                    event.preventDefault()
                    event.stopPropagation()
                    event.currentTarget.open = false
                    event.currentTarget.querySelector("summary")?.focus({ preventScroll: true })
                  }}>
                    <summary aria-label={language.t("orchestra.atlas.exploration.detail.label")} title={language.t("orchestra.atlas.exploration.detail.label")}>
                    <Icon name="adjust" />
                    </summary>
                  <label class="atv-map-detail">
                    <span>{language.t("orchestra.atlas.exploration.detail.label")}</span>
                    <select
                      aria-label={language.t("orchestra.atlas.exploration.detail.label")}
                      value={detailLevel()}
                      onChange={(event) => changeDetail(event.currentTarget.value as ExplorerDetailLevel)}
                    >
                      <For each={EXPLORER_DETAIL_LEVELS}>
                        {(level) => (
                          <option value={level}>
                            {language.t(
                              level === "overview"
                                ? "orchestra.atlas.exploration.detail.overview"
                                : level === "detail"
                                  ? "orchestra.atlas.exploration.detail.close"
                                  : "orchestra.atlas.exploration.detail.standard",
                            )}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                  </details>
                </Show>
                <button
                  type="button"
                  class="atv-explorer-relations-action"
                  ref={relationButton}
                  aria-pressed={!!selectedRelation()}
                  onClick={(event) => selectRelation(selectedRelation() ? undefined : "all", event.detail === 0)}
                >
                  <Icon name="relations" />
                  <span class="atv-control-label">{language.t("orchestra.atlas.exploration.relations.title")}</span>
                  <span>{relations().length}</span>
                </button>
              </div>
            </Show>
          </div>
          <Show
            when={!props.loading && !props.error}
            fallback={
              <div class="atv-read-state" role={props.error ? "alert" : "status"}>
                <Icon name={props.error ? "warning" : "clock"} />
                <h2>{language.t(props.error ? "orchestra.atlas.v2.read.error" : "orchestra.atlas.v2.read.loading")}</h2>
                <Show when={props.error}>
                  <p>{props.error}</p>
                  <Show when={props.onRetry}>
                    <Btn
                      label={language.t("orchestra.atlas.v2.retry")}
                      icon="refresh"
                      onClick={() => props.onRetry?.()}
                    />
                  </Show>
                </Show>
              </div>
            }
          >
            <Show when={!searching()} fallback={searchResults()}>
              <div
                class="atv-canvas-scroll"
                data-presentation={presentation()}
                data-ready={map.view.ready ? "true" : "false"}
                data-panning={map.view.panning ? "true" : "false"}
                data-camera-k={map.view.camera.k}
                data-camera-x={map.view.camera.x}
                data-camera-y={map.view.camera.y}
                ref={map.registerViewport}
                tabindex={presentation() === "map" ? 0 : undefined}
                aria-label={language.t("orchestra.atlas.v2.map.aria")}
                aria-description={language.t(presentation() === "map"
                  ? "orchestra.atlas.exploration.canvas.keyboard"
                  : "orchestra.atlas.exploration.keyboard")}
                onPointerDown={map.onPointerDown}
                onPointerMove={map.onPointerMove}
                onPointerUp={map.onPointerUp}
                onPointerCancel={map.onPointerCancel}
                onScroll={map.onScroll}
                onKeyDown={(event) => {
                  if (presentation() === "map" && event.key.toLowerCase() === "i" && !event.ctrlKey && !event.metaKey && !event.altKey) {
                    const article = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-node-id]") : undefined
                    if (article?.dataset.nodeId) {
                      event.preventDefault()
                      inspectCanvasNode(article.dataset.nodeId)
                      return
                    }
                  }
                  map.onKeyDown(event)
                }}
                style={{
                  "--atmap-pan-x": `${map.view.camera.x}px`,
                  "--atmap-pan-y": `${map.view.camera.y}px`,
                  "--atmap-zoom": map.view.camera.k,
                }}
              >
                <div
                  class="atv-canvas"
                  data-boundaries={presentation() === "list" ? boundaries() : undefined}
                  data-ready={map.view.ready ? "true" : "false"}
                  ref={map.registerCanvas}
                  role="group"
                  aria-label={language.t("orchestra.atlas.v2.map.aria")}
                  style={presentation() === "map" ? {
                    width: `${map.view.worldWidth}px`,
                    height: `${map.view.worldHeight}px`,
                    transform: `translate(${map.view.camera.x}px, ${map.view.camera.y}px) scale(${map.view.camera.k})`,
                  } : undefined}
                >
                  <Show when={presentation() === "map"} fallback={<>
                  <div class="atv-scope-boundary">
                    <div class="atv-scope-caption" ref={map.registerScope}>
                      <NodeKind node={props.scope} />
                      <button
                        type="button"
                        onClick={() => selectNode(props.scope.id)}
                        aria-label={language.t("orchestra.atlas.v2.inspect", { name: props.scope.title })}
                      >
                        {props.scope.title}
                        <Icon name="eye" />
                      </button>
                      <span class="atv-scope-count">
                        {language.plural("orchestra.atlas.v2.objects", props.inside.length, { n: props.inside.length })}
                      </span>
                    </div>
                    {lane("inside", props.inside)}
                  </div>
                  <Show when={props.consumers.length}>{lane("consumers", props.consumers)}</Show>
                  <Show when={props.dependencies.length}>{lane("dependencies", props.dependencies)}</Show>
                  </>}>
                    <For each={map.view.bands}>
                      {(band) => (
                        <div
                          class="atv-map-world-label atv-map-band-label"
                          data-band-side={band.side}
                          data-band-direction={band.direction}
                          data-band-hub={band.hubId}
                          style={{ left: `${band.x}px`, top: `${band.y}px`, width: `${band.width}px` }}
                        >
                          {language.t(band.direction === "incoming"
                            ? band.side === "left" ? "orchestra.atlas.exploration.canvas.bandConsumers" : "orchestra.atlas.exploration.canvas.bandConsumersMore"
                            : band.side === "right" ? "orchestra.atlas.exploration.canvas.bandDependencies" : "orchestra.atlas.exploration.canvas.bandDependenciesMore",
                            { name: mapNodes().find((item) => item.id === band.hubId)?.node.title ?? band.hubId })}
                        </div>
                      )}
                    </For>
                    <For each={mapNodes()}>
                      {(item) => (
                        <div
                          class="atv-map-positioned-node"
                          data-layout-node={item.id}
                          data-compact-hub={map.view.bands.some((band) => band.hubId === item.id) ? "true" : undefined}
                          data-lane={item.lane}
                          style={map.nodeStyle(item.id)}
                        >
                          <ExplorerNodeCard
                            node={item.node}
                            scopePath={props.scope.path || props.scope.id}
                            showPath={ambiguousTitles().has(item.node.title)}
                            selected={selectedNode() === item.id}
                            related={selectedEdge()?.from === item.id || selectedEdge()?.to === item.id}
                            detailLevel={detailLevel()}
                            presentation="map"
                            origin={wireOrigins().has(item.id)}
                            wireStyle={wireStyles().get(item.id)}
                            ports={nodePorts().get(item.id)}
                            owners={props.getDetail?.(item.id)?.owners}
                            onSelect={selectNode}
                            tabIndex={focusKey() === item.id ? 0 : -1}
                            onFocus={() => setView("focusKey", item.id)}
                            register={(element) => map.registerNode(item.lane, item.id, element)}
                          />
                        </div>
                      )}
                    </For>
                  </Show>
                  <Show when={presentation() === "map"}>
                    <svg class="atv-connectors" aria-label={language.t("orchestra.atlas.exploration.relations.title")}>
                      <defs>
                        <marker
                          id={markerId}
                          viewBox="0 0 8 8"
                          refX="7"
                          refY="4"
                          markerWidth="6"
                          markerHeight="6"
                          orient="auto-start-reverse"
                        >
                          <path d="M 1 1 L 7 4 L 1 7" fill="none" stroke="context-stroke" stroke-width="1.25" stroke-dasharray="none" stroke-linecap="round" stroke-linejoin="round" />
                        </marker>
                      </defs>
                      <For each={map.view.paths}>
                        {(edge) => {
                          const signature = createMemo(() => wireStyles().get(edge.from) ?? explorerWireStyle(edge.from))
                          return (
                            <g
                              role="button"
                              tabindex="-1"
                              aria-label={relationLabel(edge.id)}
                              aria-pressed={selectedRelation() === edge.id}
                              data-relation-id={edge.id}
                              data-wire-origin={edge.from}
                              data-wire-tone={signature().tone}
                              data-wire-pattern={signature().pattern}
                              data-wire-collision={signature().collision ? "true" : undefined}
                              data-selected={edge.selected ? "true" : undefined}
                              style={{
                                "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})`,
                                "--atmap-origin-dash": signature().dash,
                              }}
                              onClick={(event) => selectWire(edge.id, event)}
                              onKeyDown={(event) => {
                                if (event.key !== "Enter" && event.key !== " ") return
                                event.preventDefault()
                                selectRelation(edge.id, true)
                              }}
                            >
                              <path class="atv-relation-hit" d={edge.path} style={{ "stroke-width": `${24 / map.view.camera.k}px` }} />
                              <path class="atv-relation-underlay" d={edge.path} aria-hidden="true" />
                              <path
                                class="atv-relation-line"
                                d={edge.path}
                                classList={{ selected: edge.selected }}
                                marker-end={`url(#${markerId})`}
                              />
                            </g>
                          )
                        }}
                      </For>
                    </svg>
                  </Show>
                </div>
                {readerEntry()}
              </div>
              <Show when={presentation() === "map"}>
                <Show when={paginatedLanes().length}>
                <div class="atv-map-pagination">
                  <For each={paginatedLanes()}>
                    {(name) => (
                      <div data-map-pagination={name}>
                        <span>{name === "inside" ? props.scope.title : language.t(name === "consumers" ? "orchestra.atlas.v2.consumers" : "orchestra.atlas.v2.dependencies")}</span>
                        <ExplorerPagination
                          page={explorerPage(props[name], view.pages[name])}
                          onChange={(next) => {
                            setView("pages", name, next)
                            map.startLane(name)
                          }}
                        />
                      </div>
                    )}
                  </For>
                </div>
                </Show>
              </Show>
              <div class="atv-map-dock">
                <Show when={presentation() === "map"}>
                  <div class="atv-map-camera" role="group" aria-label={language.t("orchestra.atlas.exploration.canvas.navigation")}>
                    <button type="button" onClick={() => map.zoom(1 / 1.2)} aria-label={language.t("orchestra.workflows.canvas.zoomOut")} title={language.t("orchestra.workflows.canvas.zoomOut")}>
                      <Icon name="minus" />
                    </button>
                    <output aria-label={language.t("orchestra.atlas.exploration.canvas.zoom", { percent: zoomPercent() })}>
                      {zoomPercent()}%
                    </output>
                    <button type="button" onClick={() => map.zoom(1.2)} aria-label={language.t("orchestra.workflows.canvas.zoomIn")} title={language.t("orchestra.workflows.canvas.zoomIn")}>
                      <Icon name="plus" />
                    </button>
                    <span class="atv-map-camera-divider" aria-hidden="true" />
                    <button type="button" class="atv-map-fit" onClick={map.resetViewport} aria-label={language.t("orchestra.atlas.exploration.canvas.fit")} title={language.t("orchestra.atlas.exploration.canvas.fit")}>
                      <Icon name="expand" />
                      <span>{language.t("orchestra.atlas.exploration.canvas.fit")}</span>
                    </button>
                    <button type="button" onClick={map.fitSelection} disabled={!selectedNode() && !selectedEdge()} aria-label={language.t("orchestra.atlas.exploration.canvas.focus")} title={language.t("orchestra.atlas.exploration.canvas.focus")}>
                      <Icon name="pin" />
                    </button>
                    <Show when={map.view.camera.k < 1}>
                      <button type="button" class="atv-map-restore-reading" onClick={map.restoreReading}>
                        {language.t("orchestra.atlas.exploration.canvas.restoreReading")}
                      </button>
                    </Show>
                  </div>
                </Show>
                <footer class="atv-map-footer">
                  <details
                    class="atv-map-guide"
                    onKeyDown={(event) => {
                      if (event.key !== "Escape" || !event.currentTarget.open) return
                      event.preventDefault()
                      event.stopPropagation()
                      event.currentTarget.open = false
                      event.currentTarget.querySelector("summary")?.focus({ preventScroll: true })
                    }}
                  >
                    <summary title={language.t("orchestra.atlas.v2.map.legend")}>
                      <Icon name="relations" />
                      <span>{language.t("orchestra.atlas.v2.map.direction")}</span>
                      <Icon name="info" />
                    </summary>
                    <div class="atv-map-guide-content">
                      <p>{language.t("orchestra.atlas.v2.map.legend")}</p>
                      <dl class="atv-map-guide-counts">
                        <div><dt>{language.t("orchestra.atlas.v2.consumers")}</dt><dd>{props.consumers.length}</dd></div>
                        <div><dt>{language.t("orchestra.atlas.v2.dependencies")}</dt><dd>{props.dependencies.length}</dd></div>
                        <Show when={presentation() === "map"}>
                          <div>
                            <dt>{language.t("orchestra.atlas.exploration.canvas.connections")}</dt>
                            <dd>{map.view.paths.length}/{map.view.eligiblePaths}</dd>
                          </div>
                        </Show>
                      </dl>
                      <Show when={presentation() === "map"}>
                        <p>{language.t("orchestra.atlas.exploration.canvas.originStyle")}</p>
                        <p>{language.t("orchestra.atlas.exploration.canvas.instructions")}</p>
                        <p>{language.t("orchestra.atlas.exploration.canvas.dependenciesOnly")}</p>
                      </Show>
                      <Show when={props.read.coverage.classification !== "complete"}>
                        <p class="atv-map-coverage" data-map-coverage={props.read.coverage.classification}>
                          {language.t(props.read.coverage.classification === "partial"
                            ? "orchestra.atlas.exploration.coverage.partialKnown"
                            : "orchestra.atlas.exploration.coverage.unknownKnown")}
                        </p>
                      </Show>
                      <Show when={projection().collapsed > 0}>
                        <p>
                          {language.plural("orchestra.atlas.exploration.relations.collapsed", projection().collapsed, {
                            n: projection().collapsed,
                          })}
                        </p>
                      </Show>
                      <Show when={projection().omitted > 0}>
                        <p>
                          {language.plural("orchestra.atlas.exploration.relations.omitted", projection().omitted, {
                            n: projection().omitted,
                          })}
                        </p>
                      </Show>
                      <Show when={map.view.omittedPaths > 0}>
                        <p class="atv-map-wire-omission" role="status">
                          {language.plural("orchestra.atlas.exploration.canvas.connectionsOmitted", map.view.omittedPaths, {
                            n: map.view.omittedPaths,
                          })}
                        </p>
                      </Show>
                    </div>
                  </details>
                  <span class="atv-map-counts">
                    <span>
                      {language.t("orchestra.atlas.v2.consumers")} <b>{props.consumers.length}</b>
                    </span>
                    <span>
                      {language.t("orchestra.atlas.v2.dependencies")} <b>{props.dependencies.length}</b>
                    </span>
                    <Show when={presentation() === "map"}>
                      <span
                        class="atv-map-wire-count"
                        data-rendered-wires={map.view.paths.length}
                        data-eligible-wires={map.view.eligiblePaths}
                        data-omitted-wires={map.view.omittedPaths}
                        title={language.t("orchestra.atlas.exploration.canvas.connectionsRendered", {
                          rendered: map.view.paths.length,
                          eligible: map.view.eligiblePaths,
                        })}
                      >
                        {language.t("orchestra.atlas.exploration.canvas.connections")} <b>{map.view.paths.length}/{map.view.eligiblePaths}</b>
                      </span>
                    </Show>
                  </span>
                  <RelationCoverage coverage={props.read.coverage} compact />
                </footer>
              </div>
            </Show>
          </Show>
        </main>
        <Show
          when={selectedRelation()}
          fallback={
            <Show when={props.selection} fallback={
              <Show when={unavailableObject()}>
                {(id) => (
                  <aside
                    class="atv-inspector"
                    data-atlas-v2="object-unavailable"
                    data-requested-object={id()}
                    aria-labelledby={unavailableHeadingId}
                    onKeyDown={(event) => {
                      if (event.key !== "Escape") return
                      event.preventDefault()
                      event.stopPropagation()
                      map.closeUnavailable()
                    }}
                  >
                    <header class="atv-inspector-top">
                      <button type="button" class="atv-inspector-return" onClick={map.closeUnavailable}>
                        <Icon name="back" />
                        <span>{explorerReturnLabel()}</span>
                      </button>
                      <button
                        type="button"
                        class="atv-inline-icon"
                        aria-label={language.t("orchestra.atlas.v2.inspector.close")}
                        onClick={map.closeUnavailable}
                      >
                        <Icon name="close" />
                      </button>
                    </header>
                    <div class="atv-inspector-body">
                      <div class="atv-inspector-heading">
                        <h2 id={unavailableHeadingId} tabindex="-1" ref={map.registerHeading}>
                          {language.t("orchestra.atlas.exploration.unavailable.title")}
                        </h2>
                        <p class="atv-note" role="status">
                          {language.t("orchestra.atlas.exploration.unavailable.description")}
                        </p>
                      </div>
                      <section class="atv-inspector-section">
                        <h3>{language.t("orchestra.atlas.exploration.unavailable.identity")}</h3>
                        <AtlasIdentityValue
                          label={language.t("orchestra.atlas.exploration.unavailable.identity")}
                          value={id()}
                        />
                      </section>
                      <section class="atv-inspector-section">
                        <ReadContext read={props.read} onOpenSource={props.onOpenSource} compact />
                      </section>
                    </div>
                  </aside>
                )}
              </Show>
            }>
              {(detail) => (
                <ExplorerObjectInspector
                  detail={detail()}
                  preparationTarget={target().id}
                  onClose={map.closeInspector}
                  returnLabel={returnLabel()}
                  readingState={readingStates.get(readingKey(detail().node.id))}
                  onReadingState={saveReadingState}
                  registerHeading={map.registerHeading}
                  explorer={{ ...props, onSelect: selectNode, onDrill: drill }}
                  relationships={
                    <ExplorerObjectRelations
                      node={detail().node}
                      coverage={props.read.coverage}
                      nativeEdges={props.catalogEdges}
                      nodes={nodes()}
                      onSelectRelation={(id) => selectRelation(id, true)}
                    />
                  }
                />
              )}
            </Show>
          }
        >
          <ExplorerRelations
            relations={relations()}
            nativeEdges={props.catalogEdges}
            wireStyles={wireStyles()}
            selectedId={selectedRelation()}
            candidateIds={view.relationCandidates}
            nodes={nodes()}
            read={props.read}
            onSelectRelation={(id) => selectRelation(id, true)}
            onSelectObject={selectNode}
            onOpenSource={props.onOpenSource}
            onClose={closeRelation}
            returnLabel={returnLabel()}
            registerHeading={map.registerHeading}
          />
        </Show>
      </div>
    </div>
  )
}
