import { createEffect, createMemo, createUniqueId, For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { FactList, NodeKind, nodeIcon, OwnerRead, ReadContext, SourceLink, SourceList } from "./read-context"
import type { AtlasExplorerNode, AtlasExplorerProps, AtlasObjectDetail } from "./types"
import "./atlas-v2.css"

type Lane = "consumers" | "inside" | "dependencies"
type EdgePath = { id: string; path: string; selected: boolean }

export function ExplorerNodeCard(props: {
  node: AtlasExplorerNode
  selected?: boolean
  onSelect: (id: string) => void
  onDrill?: (id: string) => void
  onInspectKeyboard?: () => void
  register?: (element: HTMLElement) => void
}) {
  const language = useLanguage()
  return (
    <article
      class="atv-node"
      classList={{ selected: props.selected }}
      data-node-id={props.node.id}
      data-kind={props.node.kind}
      ref={props.register}
    >
      <button
        type="button"
        class="atv-node-select"
        aria-label={language.t("orchestra.atlas.v2.inspect", { name: props.node.title })}
        aria-pressed={!!props.selected}
        onClick={(event) => {
          props.onSelect(props.node.id)
          if (event.detail === 0) props.onInspectKeyboard?.()
        }}
      >
        <span class="atv-node-title">
          <span class="atv-node-icon">
            <Icon name={nodeIcon(props.node)} />
          </span>
          <strong>{props.node.title}</strong>
        </span>
        <Show
          when={props.node.purpose}
          fallback={<code class="atv-node-path">{props.node.path || props.node.id}</code>}
        >
          {(purpose) => <span class="atv-node-purpose">{purpose().text}</span>}
        </Show>
        <span class="atv-node-meta">
          <NodeKind node={props.node} />
          <Show when={props.node.factCount !== undefined}>
            <span>
              {language.plural("orchestra.atlas.v2.facts", props.node.factCount ?? 0, { n: props.node.factCount ?? 0 })}
            </span>
          </Show>
          <Show when={props.node.fileCount !== undefined && props.node.kind !== "file"}>
            <span>
              {language.plural("orchestra.atlas.v2.files", props.node.fileCount ?? 0, { n: props.node.fileCount ?? 0 })}
            </span>
          </Show>
        </span>
      </button>
      <Show when={props.node.kind !== "file" && props.onDrill}>
        <button
          type="button"
          class="atv-node-drill"
          aria-label={language.t("orchestra.atlas.v2.enter.named", { name: props.node.title })}
          onClick={() => props.onDrill?.(props.node.id)}
        >
          {language.t("orchestra.atlas.v2.enter")}
          <Icon name="arrow" />
        </button>
      </Show>
    </article>
  )
}

export function AtlasExplorer(props: AtlasExplorerProps) {
  const language = useLanguage()
  const markerId = `atlas-arrow-${createUniqueId()}`
  const [view, setView] = createStore({ filter: "", presentation: "map" as "map" | "list", paths: [] as EdgePath[] })
  const elements = new Map<string, HTMLElement>()
  let mapArea: HTMLElement | undefined
  let canvas: HTMLDivElement | undefined
  let scopeCaption: HTMLDivElement | undefined
  let inspectorHeading: HTMLHeadingElement | undefined
  let frame = 0
  let focusFrame = 0
  const filter = () => props.filter ?? view.filter
  const presentation = () => props.presentation ?? view.presentation
  const changeFilter = (filter: string) =>
    props.onChangeFilter ? props.onChangeFilter(filter) : setView("filter", filter)
  const changePresentation = (presentation: "map" | "list") =>
    props.onChangePresentation ? props.onChangePresentation(presentation) : setView("presentation", presentation)
  const matches = (node: AtlasExplorerNode) =>
    `${node.title} ${node.path} ${node.purpose?.text ?? ""}`
      .toLocaleLowerCase()
      .includes(filter().trim().toLocaleLowerCase())
  const consumers = createMemo(() => props.consumers.filter(matches))
  const inside = createMemo(() => props.inside.filter(matches))
  const dependencies = createMemo(() => props.dependencies.filter(matches))
  const target = () => props.preparationTarget ?? props.scope
  const dependencyCount = () => props.edges.filter((edge) => edge.relation === "depends-on").length

  function measure() {
    if (!canvas || presentation() !== "map") return
    for (const key of elements.keys()) if (key.startsWith("scope:")) elements.delete(key)
    if (scopeCaption) elements.set(`scope:${props.scope.id}`, scopeCaption)
    const bounds = canvas.getBoundingClientRect()
    const positions = new Map<string, DOMRect[]>()
    for (const [key, element] of elements) {
      if (!element.isConnected || !canvas.contains(element)) continue
      const id = key.slice(key.indexOf(":") + 1)
      const found = positions.get(id) ?? []
      found.push(element.getBoundingClientRect())
      positions.set(id, found)
    }
    const paths: EdgePath[] = []
    for (const edge of props.edges) {
      if (edge.relation !== "depends-on") continue
      const from = positions.get(edge.from)
      const to = positions.get(edge.to)
      if (!from?.length || !to?.length) continue
      const pairs = from.flatMap((a) => to.map((b) => ({ a, b, distance: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) })))
      pairs.sort((a, b) => a.distance - b.distance)
      const pair = pairs[0]
      if (!pair) continue
      const a = pair.a
      const b = pair.b
      const sameColumn = Math.abs(a.x - b.x) < 24
      const forward = b.x > a.x
      const x1 = (sameColumn || forward ? a.right + 2 : a.left - 2) - bounds.left
      const x2 = (sameColumn || !forward ? b.right + 2 : b.left - 2) - bounds.left
      const y1 = a.top + a.height / 2 - bounds.top
      const y2 = b.top + b.height / 2 - bounds.top
      const bend = sameColumn ? Math.max(x1, x2) + 28 : (x1 + x2) / 2
      paths.push({
        id: `${edge.from}:${edge.to}`,
        path: `M ${x1} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x2} ${y2}`,
        selected: edge.from === props.selection?.node.id || edge.to === props.selection?.node.id,
      })
    }
    setView("paths", paths)
  }

  function schedule() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }

  createEffect(() => {
    consumers()
    inside()
    dependencies()
    props.edges
    props.scope.id
    props.loading
    props.error
    props.selection?.node.id
    presentation()
    schedule()
  })

  onMount(() => {
    const observer = new ResizeObserver(schedule)
    if (mapArea) observer.observe(mapArea)
    if (canvas) observer.observe(canvas)
    schedule()
    onCleanup(() => observer.disconnect())
  })
  onCleanup(() => {
    cancelAnimationFrame(frame)
    cancelAnimationFrame(focusFrame)
  })

  function focusInspector() {
    cancelAnimationFrame(focusFrame)
    focusFrame = requestAnimationFrame(() => {
      if (inspectorHeading?.isConnected) inspectorHeading.focus()
    })
  }

  function closeInspector() {
    const id = props.selection?.node.id
    props.onClearSelection()
    cancelAnimationFrame(focusFrame)
    focusFrame = requestAnimationFrame(() => {
      const element = [...elements].find(([key, item]) => key.endsWith(`:${id}`) && item.isConnected)?.[1]
      const button =
        element?.querySelector<HTMLButtonElement>(".atv-node-select") ??
        (id === props.scope.id ? scopeCaption?.querySelector<HTMLButtonElement>("button") : undefined)
      button?.focus()
    })
  }

  function lane(name: Lane, nodes: readonly AtlasExplorerNode[]) {
    return (
      <section
        class={`atv-lane atv-lane-${name}`}
        aria-label={language.t(
          name === "consumers"
            ? "orchestra.atlas.v2.consumers"
            : name === "inside"
              ? "orchestra.atlas.v2.inside"
              : "orchestra.atlas.v2.dependencies",
        )}
      >
        <header class="atv-lane-heading">
          <div>
            <h2>
              {language.t(
                name === "consumers"
                  ? "orchestra.atlas.v2.consumers"
                  : name === "inside"
                    ? "orchestra.atlas.v2.inside"
                    : "orchestra.atlas.v2.dependencies",
              )}
            </h2>
            <span>{nodes.length}</span>
          </div>
          <p>
            {language.t(
              name === "consumers"
                ? "orchestra.atlas.v2.consumers.description"
                : name === "inside"
                  ? "orchestra.atlas.v2.map.hint"
                  : "orchestra.atlas.v2.dependencies.description",
            )}
          </p>
        </header>
        <div class="atv-lane-nodes">
          <For
            each={nodes}
            fallback={
              <p class="atv-lane-empty">
                {language.t(
                  filter()
                    ? "orchestra.atlas.v2.filter.empty"
                    : name === "consumers"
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
                selected={props.selection?.node.id === node.id}
                onSelect={props.onSelect}
                onDrill={props.onDrill}
                onInspectKeyboard={focusInspector}
                register={(element) => elements.set(`${name}:${node.id}`, element)}
              />
            )}
          </For>
        </div>
      </section>
    )
  }

  return (
    <div class="atlas-v2 atv-explorer" data-atlas-v2="explorer">
      <header class="atv-page-head">
        <div class="atv-page-heading">
          <nav class="atv-breadcrumb" aria-label={language.t("orchestra.atlas.v2.breadcrumb")}>
            <For each={props.breadcrumbs}>
              {(node, index) => (
                <>
                  <Show when={index() > 0}>
                    <Icon name="arrow" />
                  </Show>
                  <Show when={node.id !== props.scope.id} fallback={<span aria-current="page">{node.title}</span>}>
                    <button type="button" onClick={() => props.onDrill(node.id)}>
                      {node.title}
                    </button>
                  </Show>
                </>
              )}
            </For>
          </nav>
          <div class="atv-title-line">
            <span class="atv-page-icon">
              <Icon name={nodeIcon(props.scope)} />
            </span>
            <div>
              <span class="atv-eyebrow">{language.t("orchestra.atlas.v2.explore")}</span>
              <h1>{props.scope.title}</h1>
            </div>
          </div>
          <p class="atv-page-description">
            {props.scope.purpose?.text ?? language.t("orchestra.atlas.v2.explore.description")}
          </p>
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

      <ReadContext read={props.read} onOpenSource={props.onOpenSource} />

      <Show when={props.impactOrigin}>
        {(origin) => (
          <div class="atv-impact-origin" data-impact-origin={origin().id}>
            <Icon name="relations" />
            <span>
              {language.t("orchestra.atlas.v2.impact.origin")}
              <strong>{origin().title}</strong>
            </span>
            <small>{language.t("orchestra.atlas.v2.impact.fixed")}</small>
          </div>
        )}
      </Show>

      <div class="atv-workspace" classList={{ "has-inspector": !!props.selection }}>
        <main class="atv-map-area" ref={mapArea}>
          <div class="atv-map-toolbar">
            <div class="atv-toolbar-start">
              <Show when={props.onBack}>
                <Btn
                  icon="back"
                  ariaLabel={language.t("orchestra.atlas.v2.backScope")}
                  tip={language.t("orchestra.atlas.v2.backScope")}
                  onClick={() => props.onBack?.()}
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
            <label class="atv-search">
              <Icon name="search" />
              <input
                type="search"
                aria-label={language.t("orchestra.atlas.v2.filter")}
                placeholder={language.t("orchestra.atlas.v2.filter")}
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
            <div class="atv-canvas-scroll" data-presentation={presentation()}>
              <div class="atv-canvas" ref={canvas} role="group" aria-label={language.t("orchestra.atlas.v2.map.aria")}>
                <Show when={presentation() === "map"}>
                  <svg class="atv-connectors" aria-hidden="true">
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
                        <path d="M 1 1 L 7 4 L 1 7" fill="none" stroke="context-stroke" stroke-width="1.25" />
                      </marker>
                    </defs>
                    <For each={view.paths}>
                      {(edge) => (
                        <path
                          d={edge.path}
                          classList={{ selected: edge.selected, muted: !!props.selection && !edge.selected }}
                          marker-end={`url(#${markerId})`}
                        />
                      )}
                    </For>
                  </svg>
                </Show>
                {lane("consumers", consumers())}
                <div class="atv-scope-boundary">
                  <div class="atv-scope-caption" ref={scopeCaption}>
                    <NodeKind node={props.scope} />
                    <button
                      type="button"
                      onClick={(event) => {
                        props.onSelect(props.scope.id)
                        if (event.detail === 0) focusInspector()
                      }}
                      aria-label={language.t("orchestra.atlas.v2.inspect", { name: props.scope.title })}
                    >
                      {props.scope.title}
                      <Icon name="eye" />
                    </button>
                  </div>
                  {lane("inside", inside())}
                </div>
                {lane("dependencies", dependencies())}
              </div>
            </div>
            <footer class="atv-map-footer">
              <p>
                <Icon name="relations" />
                {language.t("orchestra.atlas.v2.map.legend")}
              </p>
              <span>
                {language.plural("orchestra.atlas.v2.relations", dependencyCount(), { n: dependencyCount() })}
              </span>
              <Show when={filter()}>
                <p>{language.t("orchestra.atlas.v2.filter.notice")}</p>
              </Show>
              <Show when={!dependencyCount() && props.read.coverage.classification !== "complete"}>
                <p>{language.t("orchestra.atlas.v2.emptyCoverage")}</p>
              </Show>
            </footer>
          </Show>
        </main>
        <Show when={props.selection}>
          {(detail) => (
            <ObjectInspector
              detail={detail()}
              preparationTarget={target().id}
              onClose={closeInspector}
              registerHeading={(element) => {
                inspectorHeading = element
              }}
              explorer={props}
            />
          )}
        </Show>
      </div>
    </div>
  )
}

function ObjectInspector(props: {
  detail: AtlasObjectDetail
  preparationTarget: string
  onClose: () => void
  registerHeading: (element: HTMLHeadingElement) => void
  explorer: AtlasExplorerProps
}) {
  const language = useLanguage()
  const [view, setView] = createStore({ tab: "summary" as "summary" | "facts" | "sources" })
  const titleId = `atlas-inspector-${createUniqueId()}`
  const node = () => props.detail.node
  const selectedId = createMemo(() => node().id)
  createEffect(() => {
    selectedId()
    setView("tab", "summary")
  })
  return (
    <aside
      class="atv-inspector"
      data-atlas-v2="inspector"
      data-selected-id={node().id}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        props.onClose()
      }}
    >
      <header class="atv-inspector-top">
        <span>{language.t("orchestra.atlas.v2.inspector")}</span>
        <button
          type="button"
          class="atv-inline-icon"
          aria-label={language.t("orchestra.atlas.v2.inspector.close")}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div class="atv-inspector-heading">
        <NodeKind node={node()} />
        <h2 id={titleId} tabindex="-1" ref={props.registerHeading}>
          {node().title}
        </h2>
        <code>{node().path || node().id}</code>
        <Show when={node().external}>
          <span class="atv-note">{language.t("orchestra.atlas.v2.external")}</span>
        </Show>
        <Show when={props.detail.canDrill}>
          <Btn
            label={language.t("orchestra.atlas.v2.enter")}
            icon="arrow"
            onClick={() => props.explorer.onDrill(node().id)}
          />
        </Show>
      </div>
      <div class="atv-inspector-tabs" role="group" aria-label={language.t("orchestra.atlas.v2.inspector")}>
        <button type="button" aria-pressed={view.tab === "summary"} onClick={() => setView("tab", "summary")}>
          {language.t("orchestra.atlas.v2.inspector.summary")}
        </button>
        <button type="button" aria-pressed={view.tab === "facts"} onClick={() => setView("tab", "facts")}>
          {language.t("orchestra.atlas.v2.inspector.facts")}
          <Show when={props.detail.facts}>
            <span>{props.detail.facts?.length}</span>
          </Show>
        </button>
        <button type="button" aria-pressed={view.tab === "sources"} onClick={() => setView("tab", "sources")}>
          {language.t("orchestra.atlas.v2.inspector.sources")}
        </button>
      </div>
      <div class="atv-inspector-body">
        <Show when={view.tab === "summary"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.purpose")}</h3>
            <Show
              when={node().purpose}
              fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.purpose.missing")}</p>}
            >
              {(purpose) => (
                <>
                  <p>{purpose().text}</p>
                  <SourceLink source={purpose().source} onOpen={props.explorer.onOpenSource} />
                </>
              )}
            </Show>
          </section>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.ownership")}</h3>
            <OwnerRead
              owners={props.detail.owners}
              policy={props.detail.policy}
              onOpenSource={props.explorer.onOpenSource}
            />
            <Btn
              label={language.t("orchestra.atlas.v2.ownership.open")}
              icon="fact"
              disabled={!props.detail.ownershipAvailable}
              tip={
                !props.detail.ownershipAvailable ? language.t("orchestra.atlas.v2.ownership.unavailable") : undefined
              }
              onClick={() => props.explorer.onOpenOwnership(node().id)}
            />
          </section>
          <section class="atv-inspector-section">
            <div class="atv-section-title">
              <h3>{language.t("orchestra.atlas.v2.inspector.facts")}</h3>
              <Show when={(props.detail.facts?.length ?? 0) > 2}>
                <button type="button" class="atv-text-action" onClick={() => setView("tab", "facts")}>
                  {language.t("orchestra.atlas.v2.facts.more")}
                  <Icon name="arrow" />
                </button>
              </Show>
            </div>
            <FactList facts={props.detail.facts?.slice(0, 2)} onOpen={props.explorer.onOpenFact} />
          </section>
        </Show>
        <Show when={view.tab === "facts"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.facts.attached")}</h3>
            <p class="atv-note">{language.t("orchestra.atlas.v2.facts.note")}</p>
            <FactList facts={props.detail.facts} onOpen={props.explorer.onOpenFact} />
          </section>
        </Show>
        <Show when={view.tab === "sources"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.sources")}</h3>
            <SourceList sources={props.detail.sources} onOpen={props.explorer.onOpenSource} />
          </section>
        </Show>
      </div>
      <footer class="atv-inspector-actions">
        <Btn
          label={language.t("orchestra.atlas.v2.impact")}
          icon="relations"
          disabled={!props.explorer.onInvestigateImpact}
          tip={!props.explorer.onInvestigateImpact ? language.t("orchestra.atlas.v2.unavailable") : undefined}
          onClick={() => props.explorer.onInvestigateImpact?.(node().id)}
        />
        <Btn
          label={language.t("orchestra.atlas.v2.ask")}
          icon="search"
          disabled={!props.explorer.onAsk}
          onClick={() => props.explorer.onAsk?.(node().id)}
        />
        <Show when={props.explorer.onSetPreparationTarget && props.preparationTarget !== node().id}>
          <button
            type="button"
            class="atv-text-action"
            onClick={() => props.explorer.onSetPreparationTarget?.(node().id)}
          >
            <Icon name="pin" />
            {language.t("orchestra.atlas.v2.prepare.use")}
          </button>
        </Show>
      </footer>
    </aside>
  )
}
