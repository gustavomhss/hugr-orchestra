import { createEffect, createMemo, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { ReadContext, RelationCoverage } from "./read-context"
import { explorerPage, explorerRelationId, explorerWithin } from "./exploration"
import { ExplorerWireSwatch } from "./explorer-wire-swatch"
import type { ExplorerWireStyle } from "./exploration-wire"
import type { ExplorerNativeRelation, ExplorerRelation } from "./exploration"
import type { AtlasCoverageView, AtlasExplorerNode, AtlasReadView, AtlasSourceReference } from "./types"

export function ExplorerRelations(props: {
  relations: readonly ExplorerRelation[]
  selectedId?: string
  candidateIds?: readonly string[]
  nativeEdges?: readonly ExplorerNativeRelation[]
  wireStyles?: ReadonlyMap<string, ExplorerWireStyle>
  nodes: ReadonlyMap<string, AtlasExplorerNode>
  read: AtlasReadView
  onSelectRelation: (id: string) => void
  onSelectObject: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onClose: () => void
  returnLabel?: string
  registerHeading: (element: HTMLHeadingElement) => void
}) {
  const language = useLanguage()
  const heading = `atlas-relations-${createUniqueId()}`
  let body: HTMLDivElement | undefined
  const [view, setView] = createStore({ page: 0 })
  const selected = createMemo(() => {
    const projected = props.relations.find((edge) => edge.id === props.selectedId)
    if (projected) return projected
    const links = props.nativeEdges?.filter((edge) => explorerRelationId(edge) === props.selectedId)
    if (!links?.length) return
    return { ...links[0], id: explorerRelationId(links[0]), links, nativeAvailable: true }
  })
  const relationId = createMemo(() => selected()?.id)
  createEffect(() => {
    relationId()
    props.selectedId
    props.read.manifestId
    props.read.revision
    setView("page", 0)
    // A relation row can be reached below the list fold. Its new reading
    // starts at the direction and coverage, independently of that list scroll.
    queueMicrotask(() => { if (body?.isConnected) body.scrollTop = 0 })
  })
  const links = createMemo(() => explorerPage(selected()?.links ?? [], view.page, 12))
  const relations = createMemo(() => explorerPage(props.candidateIds?.length
    ? props.relations.filter((edge) => props.candidateIds!.includes(edge.id)) : props.relations, view.page, 18))
  const label = (id: string) => props.nodes.get(id)?.title ?? id
  const endpoint = (id: string, origin = false) => (
    <button type="button" class="atv-relation-endpoint" onClick={() => props.onSelectObject(id)}>
      <strong>
        <Show when={origin}><ExplorerWireSwatch origin={id} signature={props.wireStyles?.get(id)} /></Show>
        {label(id)}
      </strong>
      <code dir="ltr" title={props.nodes.get(id)?.path ?? id}>{props.nodes.get(id)?.path ?? id}</code>
      <Icon name="arrow" />
    </button>
  )
  return (
    <aside
      class="atv-inspector atv-relation-inspector"
      data-atlas-v2="relation-inspector"
      data-selected-relation={selected()?.id ?? "all"}
      data-relation-candidates={props.candidateIds?.length || undefined}
      aria-labelledby={heading}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        props.onClose()
      }}
    >
      <header class="atv-inspector-top">
        <Show when={props.returnLabel} fallback={<span>{language.t("orchestra.atlas.exploration.relations.title")}</span>}>
          <button type="button" class="atv-inspector-return" onClick={props.onClose}>
            <Icon name="back" />
            {props.returnLabel}
          </button>
        </Show>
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
        <Show when={selected()}>
          <span class="atv-relation-kind">
            <Icon name={selected()?.relation === "contains" ? "tree" : "relations"} />
            {language.t(
              selected()?.relation === "contains"
                ? "orchestra.atlas.exploration.relations.contains"
                : "orchestra.atlas.exploration.relations.depends",
            )}
          </span>
        </Show>
        <h2 id={heading} tabindex="-1" ref={props.registerHeading}>
          {language.t(
            selected() ? "orchestra.atlas.exploration.relations.detail" : "orchestra.atlas.exploration.relations.title",
          )}
        </h2>
        <Show when={selected()}>
          <button type="button" class="atv-text-action" onClick={() => props.onSelectRelation("all")}>
            <Icon name="back" />
            {language.t("orchestra.atlas.exploration.relations.all")}
          </button>
        </Show>
      </div>
      <div class="atv-inspector-body" ref={body}>
        <section class="atv-inspector-section">
          <RelationCoverage coverage={props.read.coverage} />
        </section>
        <Show
          when={selected()}
          fallback={
            <section class="atv-inspector-section">
              <Show when={(props.candidateIds?.length ?? 0) > 1}>
                <p class="atv-note atv-relation-ambiguity">
                  {language.t("orchestra.atlas.exploration.relations.ambiguous")}
                </p>
              </Show>
              <Show when={props.selectedId && props.selectedId !== "all"}>
                <p class="atv-note" role="status">
                  {language.t("orchestra.atlas.exploration.relations.unavailableSelection")}
                </p>
              </Show>
              <p class="atv-note">{language.t("orchestra.atlas.exploration.relations.explanation")}</p>
              <p class="atv-note">{language.t("orchestra.atlas.exploration.relations.countNote")}</p>
              <For
                each={relations().items}
                fallback={<p class="atv-muted">{language.t("orchestra.atlas.exploration.relations.empty")}</p>}
              >
                {(edge) => (
                  <button
                    type="button"
                    class="atv-relation-row"
                    data-relation-id={edge.id}
                    onClick={() => props.onSelectRelation(edge.id)}
                  >
                    <span>
                      <Show when={edge.relation === "depends-on"}><ExplorerWireSwatch origin={edge.from} signature={props.wireStyles?.get(edge.from)} /></Show>
                      <strong>{label(edge.from)}</strong>
                      <Icon name="arrow" />
                      <strong>{label(edge.to)}</strong>
                    </span>
                    <span class="atv-relation-row-paths">
                      <code dir="ltr">{props.nodes.get(edge.from)?.path ?? edge.from}</code>
                      <Icon name="arrow" />
                      <code dir="ltr">{props.nodes.get(edge.to)?.path ?? edge.to}</code>
                    </span>
                    <small>
                      {language.t(
                        edge.relation === "contains"
                          ? "orchestra.atlas.exploration.relations.contains"
                          : "orchestra.atlas.exploration.relations.depends",
                      )}
                    </small>
                    <Show when={edge.nativeAvailable}>
                      <small>
                        {language.plural("orchestra.atlas.exploration.relations.links", edge.links.length, {
                          n: edge.links.length,
                        })}
                      </small>
                    </Show>
                  </button>
                )}
              </For>
            </section>
          }
        >
          {(edge) => (
            <>
              <section class="atv-inspector-section atv-relation-direction">
                <h3>{language.t("orchestra.atlas.exploration.relations.from")}</h3>
                {endpoint(edge().from, edge().relation === "depends-on")}
                <span class="atv-relation-verb">
                  <Icon name="down" />
                  {language.t(
                    edge().relation === "contains"
                      ? "orchestra.atlas.exploration.relations.contains"
                      : "orchestra.atlas.exploration.relations.depends",
                  )}
                </span>
                {endpoint(edge().to)}
                <p class="atv-note">
                  {language.t(
                    edge().relation === "contains"
                      ? "orchestra.atlas.exploration.relations.containmentNote"
                      : "orchestra.atlas.exploration.relations.dependencyNote",
                  )}
                </p>
              </section>
              <section class="atv-inspector-section">
                <h3>{language.t("orchestra.atlas.exploration.relations.witnesses")}</h3>
                <Show
                  when={edge().nativeAvailable}
                  fallback={<p class="atv-note">{language.t("orchestra.atlas.exploration.relations.unavailable")}</p>}
                >
                  <p class="atv-note">
                    {language.plural("orchestra.atlas.exploration.relations.links", edge().links.length, {
                      n: edge().links.length,
                    })}
                  </p>
                  <ol class="atv-relation-witnesses">
                    <For each={links().items}>
                      {(link) => (
                        <li>
                          <button type="button" onClick={() => props.onSelectObject(link.from)}>
                            <code>{link.from}</code>
                          </button>
                          <span>
                            <Icon name="down" />
                            {language.t(
                              link.relation === "contains"
                                ? "orchestra.atlas.exploration.relations.contains"
                                : "orchestra.atlas.exploration.relations.depends",
                            )}
                          </span>
                          <button type="button" onClick={() => props.onSelectObject(link.to)}>
                            <code>{link.to}</code>
                          </button>
                          <small>
                            {language.t(
                              link.source === "code-index"
                                ? "orchestra.atlas.exploration.relations.codeSource"
                                : "orchestra.atlas.exploration.relations.gitSource",
                            )}
                          </small>
                        </li>
                      )}
                    </For>
                  </ol>
                </Show>
              </section>
            </>
          )}
        </Show>
        <section class="atv-inspector-section">
          <ReadContext read={props.read} onOpenSource={props.onOpenSource} compact />
        </section>
      </div>
      <Show when={(selected() ? links() : relations()).last > 0}>
        <ExplorerPagination page={selected() ? links() : relations()} onChange={(page) => setView("page", page)} />
      </Show>
    </aside>
  )
}

export function ExplorerObjectRelations(props: {
  node: AtlasExplorerNode
  coverage: AtlasCoverageView
  nativeEdges?: readonly ExplorerNativeRelation[]
  nodes: ReadonlyMap<string, AtlasExplorerNode>
  onSelectRelation: (id: string) => void
}) {
  const language = useLanguage()
  const [view, setView] = createStore({ page: 0, open: false })
  const selectedId = createMemo(() => props.node.id)
  createEffect(() => {
    selectedId()
    setView({ page: 0, open: false })
  })
  const adjacent = createMemo(() => {
    const id = selectedId()
    return (props.nativeEdges ?? [])
      .filter(
        (edge) =>
          edge.relation === "depends-on" && explorerWithin(edge.from, id) !== explorerWithin(edge.to, id),
      )
      .map((edge) => {
        const fromInside = explorerWithin(edge.from, id)
        const other = fromInside ? edge.to : edge.from
        return { edge, other, direction: fromInside ? "dependencies" : "consumers" }
      })
  })
  const page = createMemo(() => explorerPage(adjacent(), view.page, 6))
  return (
    <section class="atv-inspector-section atv-object-relations">
      <RelationCoverage coverage={props.coverage} />
      <details open={view.open} onToggle={(event) => setView("open", event.currentTarget.open)}>
        <summary>
          <h3>{language.t("orchestra.atlas.exploration.relations.title")}</h3>
          <span>{adjacent().length}</span>
          <Icon name="chev" />
        </summary>
        <Show
          when={props.nativeEdges}
          fallback={<p class="atv-note">{language.t("orchestra.atlas.exploration.relations.unavailable")}</p>}
        >
          <For
            each={page().items}
            fallback={<p class="atv-note">{language.t("orchestra.atlas.exploration.relations.empty")}</p>}
          >
            {(entry) => (
              <button
                type="button"
                class="atv-relation-row"
                onClick={() => props.onSelectRelation(explorerRelationId(entry.edge))}
              >
                <small>
                  {language.t(
                    entry.direction === "dependencies"
                      ? "orchestra.atlas.v2.dependencies"
                      : "orchestra.atlas.v2.consumers",
                  )}
                </small>
                <span>
                  <strong dir="auto" title={props.nodes.get(entry.other)?.title ?? entry.other}>{props.nodes.get(entry.other)?.title ?? entry.other}</strong>
                  <Icon name="arrow" />
                </span>
                <code dir="ltr">{props.nodes.get(entry.other)?.path ?? entry.other}</code>
              </button>
            )}
          </For>
          <Show when={page().last > 0}>
            <ExplorerPagination page={page()} onChange={(page) => setView("page", page)} />
          </Show>
        </Show>
      </details>
    </section>
  )
}

export function ExplorerPagination(props: {
  page: { page: number; last: number; start: number; end: number; total: number }
  onChange: (page: number) => void
}) {
  const language = useLanguage()
  return (
    <nav class="atv-explorer-pagination" aria-label={language.t("orchestra.atlas.exploration.pagination")}>
      <button
        type="button"
        disabled={props.page.page <= 0}
        aria-label={language.t("orchestra.atlas.exploration.previous")}
        onClick={() => props.onChange(props.page.page - 1)}
      >
        <Icon name="back" />
      </button>
      <span aria-live="polite">
        {language.t("orchestra.atlas.exploration.range", {
          start: props.page.start,
          end: props.page.end,
          total: props.page.total,
        })}
      </span>
      <button
        type="button"
        disabled={props.page.page >= props.page.last}
        aria-label={language.t("orchestra.atlas.exploration.next")}
        onClick={() => props.onChange(props.page.page + 1)}
      >
        <Icon name="arrow" />
      </button>
    </nav>
  )
}

