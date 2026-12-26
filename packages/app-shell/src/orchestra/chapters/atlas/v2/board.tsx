import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Icon } from "../kit/chips"
import type { AtlasModel } from "../atlas-model"
import type { createWorkspaceModel } from "./model"
import { projectBoard } from "./board-data"
import "./board.css"

export function AtlasBoard(props: {
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  model: AtlasModel
  onSelect: (id: string) => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const board = createMemo(() => projectBoard(props.workspace.catalog, props.model.R.territories))
  const [ui, set] = createStore({ search: "", limit: 12 })
  const file = () => (board().membership.has(atlas.route().query.boardFile) ? atlas.route().query.boardFile : undefined)
  const group = () => board().groups.get(file() ? board().membership.get(file()!)! : atlas.route().query.boardGroup)
  const links = createMemo(() => (group() ? board().around(file() ?? group()!.id, !!file()) : undefined))
  const name = (key: string) =>
    board().groups.get(key)?.name === "."
      ? props.model.R.project
      : (board().groups.get(key)?.name ?? props.workspace.nodes.get(key)?.title ?? key)
  const focus = (groupId?: string, fileId?: string) => {
    set({ search: "", limit: 12 })
    atlas.setQuery({ boardGroup: groupId, boardFile: fileId })
  }
  const count = (n: number) => language.plural("orchestra.atlas.v2.files", n, { n })
  const matches = createMemo(() => {
    const q = ui.search.trim().toLowerCase()
    if (!q) return group()?.files ?? []
    return (group()?.files ?? []).filter(
      (id) => id.toLowerCase().includes(q) || props.workspace.nodes.get(id)?.purpose?.text.toLowerCase().includes(q),
    )
  })
  function column(incoming: boolean) {
    const rows = createMemo(() =>
      [...(links()?.[incoming ? "incoming" : "outgoing"] ?? [])].sort((a, b) => b[1].length - a[1].length),
    )
    return (
      <div class="ab-column">
        <strong>
          {language.t(incoming ? "orchestra.atlas.v2.consumers" : "orchestra.atlas.v2.dependencies")} · {rows().length}
        </strong>
        <For
          each={rows()}
          fallback={
            <small>
              {language.t(incoming ? "orchestra.atlas.v2.noConsumers" : "orchestra.atlas.v2.noDependencies")}
            </small>
          }
        >
          {([key, pairs]) => {
            const [view, setView] = createStore({ open: false, limit: 12 })
            return (
              <details onToggle={(event) => setView("open", event.currentTarget.open)}>
                <summary>
                  {name(key)} · {pairs.length}
                </summary>
                <button type="button" onClick={() => (file() ? focus(board().membership.get(key), key) : focus(key))}>
                  {language.t("orchestra.atlas.v2.inspect", { name: name(key) })}
                  <Icon name="arrow" />
                </button>
                <Show when={view.open && !file()}>
                  <div class="ab-pairs">
                    <For each={pairs.slice(0, view.limit)}>
                      {(pair) => (
                        <button type="button" onClick={() => props.onSelect(incoming ? pair.from : pair.to)}>
                          <code dir="ltr">
                            {pair.from} → {pair.to}
                          </code>
                        </button>
                      )}
                    </For>
                    <Show when={pairs.length > view.limit}>
                      <button type="button" onClick={() => setView("limit", (n) => n + 24)}>
                        {language.plural("orchestra.atlas.v2.map.below", pairs.length - view.limit, {
                          n: pairs.length - view.limit,
                        })}
                      </button>
                    </Show>
                  </div>
                </Show>
              </details>
            )
          }}
        </For>
      </div>
    )
  }
  return (
    <Show when={board().ordered.length}>
      <section class="ab-board" data-atlas-v2="project-board" aria-label={language.t("orchestra.atlas.v2.map.aria")}>
        <div class="ab-head">
          <button type="button" onClick={() => focus()}>
            <Icon name="graph" />
            {props.model.R.project}
          </button>
          <Show when={group()}>
            {(g) => (
              <button type="button" onClick={() => focus(g().id)}>
                <Icon name="chev" />
                {name(g().id)}
              </button>
            )}
          </Show>
          <small>{language.t(`orchestra.atlas.v2.coverage.${props.workspace.catalog.coverage.classification}`)}</small>
        </div>
        <Show
          when={group()}
          fallback={
            <div class="ab-groups">
              <For each={board().ordered}>
                {(g) => (
                  <button type="button" onClick={() => focus(g.id)}>
                    <Icon name={g.owner ? "territory" : "stack"} />
                    <strong>{name(g.id)}</strong>
                    <small>{g.owner}</small>
                    <small>{count(g.files.length)}</small>
                  </button>
                )}
              </For>
            </div>
          }
        >
          {(g) => (
            <div class="ab-graph">
              {column(true)}
              <div class="ab-center" aria-live="polite">
                <Icon name="graph" />
                <strong>{name(file() ?? g().id)}</strong>
                <Show
                  when={file()}
                  fallback={
                    <>
                      <small>{g().owner}</small>
                      <small>{count(g().files.length)}</small>
                    </>
                  }
                >
                  {(id) => (
                    <>
                      <code>{id()}</code>
                      <span>{props.workspace.nodes.get(id())?.purpose?.text}</span>
                      <button type="button" onClick={() => props.onSelect(id())}>
                        {language.t("orchestra.atlas.v2.inspector")}
                        <Icon name="arrow" />
                      </button>
                    </>
                  )}
                </Show>
              </div>
              {column(false)}
            </div>
          )}
        </Show>
        <Show when={group()}>
          <label class="ab-find">
            <Icon name="search" />
            <input
              type="search"
              aria-label={language.t("orchestra.atlas.v2.filter")}
              placeholder={language.t("orchestra.atlas.v2.filter")}
              value={ui.search}
              onInput={(e) => set({ search: e.currentTarget.value, limit: 12 })}
            />
          </label>
        </Show>
        <Show when={group()}>
          <div class="ab-files">
            <For
              each={matches().slice(0, ui.limit)}
              fallback={<small>{language.t("orchestra.atlas.v2.filter.empty")}</small>}
            >
              {(id) => (
                <button
                  type="button"
                  aria-pressed={file() === id}
                  onClick={() => focus(board().membership.get(id), id)}
                >
                  <Icon name="fact" />
                  <code>{id}</code>
                </button>
              )}
            </For>
            <Show when={matches().length > ui.limit}>
              <button type="button" onClick={() => set("limit", (n) => n + 24)}>
                {language.plural("orchestra.atlas.v2.map.below", matches().length - ui.limit, {
                  n: matches().length - ui.limit,
                })}
              </button>
            </Show>
          </div>
        </Show>
      </section>
    </Show>
  )
}
