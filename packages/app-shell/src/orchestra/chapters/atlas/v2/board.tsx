import { createEffect, createMemo, For, onCleanup, Show } from "solid-js"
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
  query: string
  clearSearch: () => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const board = createMemo(() => projectBoard(props.workspace.catalog, props.model.R.territories))
  const pageSize = 4
  const [ui, set] = createStore({
    search: "",
    connection: "",
    page: 0,
    limit: 12,
    incoming: 0,
    outgoing: 0,
    pairLimit: 12,
  })
  const file = createMemo(() =>
    board().membership.has(atlas.route().query.boardFile) ? atlas.route().query.boardFile : undefined,
  )
  const group = createMemo(() => {
    const id = file()
    return board().groups.get(
      id ? (board().folders.get(id) ?? board().detail.get(id)!) : atlas.route().query.boardGroup,
    )
  })
  const links = createMemo(() => (group() ? board().around(file() ?? group()!.id, !!file()) : undefined))
  const structural = () => !links()?.incoming.size && !links()?.outgoing.size
  // When the map already shows folders, reserve the inspector for direct file access.
  const parts = createMemo(() => (ui.search.trim() || structural() ? undefined : board().parts.get(group()?.id ?? "")))
  const sideOfSelection = () => (atlas.route().query.boardSide === "outgoing" ? "outgoing" : "incoming")
  const neighbor = () => atlas.route().query.boardLink
  const selection = createMemo(() => links()?.[sideOfSelection()].get(neighbor()))
  function inspect(key?: string, side?: "incoming" | "outgoing") {
    atlas.setQuery({ boardLink: key, boardSide: side }, true)
  }
  // Closing an inspector updates the route without changing the map's focus.
  const focusKey = createMemo(() => file() ?? group()?.id)
  createEffect(() => {
    focusKey()
    set({ search: "", connection: "", limit: 12, incoming: 0, outgoing: 0, pairLimit: 12, page: 0 })
  })
  function connect(graph: HTMLDivElement) {
    const svg = graph.querySelector("svg.ab-wires")!
    const draw = () => {
      const center = graph.querySelector(".ab-center")?.getBoundingClientRect()
      const bounds = graph.getBoundingClientRect()
      if (!center || !bounds.width) return
      const lines = Array.from(graph.querySelectorAll(".ab-link"), (button) => {
        const box = button.getBoundingClientRect()
        const left = box.left < center.left
        const x = (left ? box.right : box.left) - bounds.left
        const y = box.top + box.height / 2 - bounds.top
        const end = (left ? center.left : center.right) - bounds.left
        const mid = (x + end) / 2
        const cy = center.top + center.height / 2 - bounds.top
        const line = document.createElementNS("http://www.w3.org/2000/svg", "path")
        line.setAttribute("d", `M${x} ${y} C${mid} ${y},${mid} ${cy},${end} ${cy}`)
        line.setAttribute("data-selected", button.getAttribute("aria-pressed") ?? "false")
        line.setAttribute("data-side", button.getAttribute("data-side")!)
        return line
      })
      svg.replaceChildren(...lines)
    }
    const observer = new ResizeObserver(draw)
    createEffect(() => {
      links()
      ui.incoming
      ui.outgoing
      ui.page
      ui.connection
      board()
      selection()
      const frame = requestAnimationFrame(() => {
        observer.disconnect()
        observer.observe(graph)
        graph.querySelectorAll(".ab-link,.ab-center,.ab-column").forEach((el) => observer.observe(el))
        draw()
      })
      onCleanup(() => cancelAnimationFrame(frame))
    })
    onCleanup(() => observer.disconnect())
  }
  const name = (key: string) => {
    const label = board().groups.get(key)?.name
    if (label === ".") return language.t("orchestra.atlas.v2.board.root")
    if (label === "") return language.t("orchestra.atlas.v2.board.directFiles")
    return label ?? props.workspace.nodes.get(key)?.title ?? key
  }
  const focus = (groupId?: string, fileId?: string) => {
    props.clearSearch()
    set({ search: "", limit: 12 })
    atlas.setQuery({ boardGroup: groupId, boardFile: fileId, boardLink: undefined, boardSide: undefined })
  }
  const count = (n: number) => language.plural("orchestra.atlas.v2.files", n, { n })
  const relative = (id: string) => {
    const parent = group()?.parentFeature
    const base = parent ? board().groups.get(parent)?.path : group()?.path
    return base && id.startsWith(base + "/") ? id.slice(base.length + 1) : id
  }
  const files = createMemo(() => {
    const ids = group()?.files ?? []
    const selected = file()
    if (!selected) return ids
    const folder = selected.slice(0, selected.lastIndexOf("/") + 1)
    const stem = selected.slice(
      0,
      selected.lastIndexOf(".") > folder.length ? selected.lastIndexOf(".") : selected.length,
    )
    const related: string[] = []
    const siblings: string[] = []
    const rest: string[] = []
    for (const id of ids) {
      if (id === selected) continue
      if (id.startsWith(stem + ".") || id.startsWith(stem + "-")) related.push(id)
      else if (id.slice(0, id.lastIndexOf("/") + 1) === folder) siblings.push(id)
      else rest.push(id)
    }
    return [selected, ...related, ...siblings, ...rest]
  })
  const contents = createMemo(() => {
    const active = group()
    if (!active) return board().ordered.map((item) => item.id)
    if (!structural()) return []
    return (
      board()
        .parts.get(active.id)
        ?.map((item) => item.id) ?? files().filter((id) => id !== file())
    )
  })
  const page = createMemo(() => contents().slice(ui.page, ui.page + 8))
  const results = createMemo(() => {
    const query = props.query.trim().toLowerCase()
    if (group() || !query) return []
    const areas = [...board().ordered, ...board().shortcuts]
      .filter((g) => name(g.id).toLowerCase().includes(query))
      .sort((a, b) => Number(name(b.id).toLowerCase() === query) - Number(name(a.id).toLowerCase() === query))
      .map((g) => ({ group: g.id, file: "" }))
    const direct = [...areas]
    const hits: typeof areas = []
    for (const [file, group] of board().detail) {
      if (
        file.toLowerCase().includes(query) ||
        props.workspace.nodes.get(file)?.purpose?.text.toLowerCase().includes(query)
      )
        (name(file).toLowerCase().includes(query) ? direct : hits).push({ file, group })
    }
    return [...direct, ...hits]
  })
  function areas(right: boolean) {
    return (
      <div class="ab-column">
        <For each={page().filter((_, i) => i % 2 === Number(right))}>
          {(id) => {
            const g = board().groups.get(id)
            return (
              <button
                class="ab-link"
                data-side="area"
                type="button"
                title={g?.path ?? id}
                onClick={() => (g ? focus(g.id) : focus(board().detail.get(id), id))}
              >
                <strong>
                  <Icon name={!g ? "fact" : g.owner ? "territory" : "stack"} />
                  {name(id)}
                </strong>
                <Show when={g?.owner}>
                  <small>{g?.owner}</small>
                </Show>
                <small class="ab-footer">
                  {g
                    ? count(g.files.length)
                    : relative(id).split("/").slice(0, -1).join("/") || language.t("orchestra.atlas.v2.kind.file")}
                  <Icon name="chev" />
                </small>
              </button>
            )
          }}
        </For>
      </div>
    )
  }
  const matches = createMemo(() => {
    const q = ui.search.trim().toLowerCase()
    if (!q) return files()
    return files().filter(
      (id) => id.toLowerCase().includes(q) || props.workspace.nodes.get(id)?.purpose?.text.toLowerCase().includes(q),
    )
  })
  const normalize = (text: string) => text.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  const connectionQuery = createMemo(() => normalize(ui.connection))
  const matchesConnection = (key: string) => {
    const q = connectionQuery()
    if (!q) return true
    if (file()) return normalize(key).includes(q)
    const entry = board().groups.get(key)
    return (
      normalize(name(key)).includes(q) ||
      normalize(entry?.path ?? "").includes(q) ||
      !!(entry?.area && normalize(name(entry.area)).includes(q))
    )
  }
  function column(incoming: boolean) {
    const side = incoming ? "incoming" : "outgoing"
    const offset = () => ui[side]
    const move = (delta: number) => {
      set(side, offset() + delta)
      if (selection() && sideOfSelection() === side) inspect()
    }
    const all = createMemo(() => [...(links()?.[side] ?? [])].sort((a, b) => b[1].length - a[1].length))
    const rows = createMemo(() => (connectionQuery() ? all().filter(([key]) => matchesConnection(key)) : all()))
    createEffect(() => {
      if (!selection() || sideOfSelection() !== side) return
      const index = rows().findIndex(([key]) => key === neighbor())
      if (index >= 0) set(side, Math.floor(index / pageSize) * pageSize)
    })
    return (
      <div class="ab-column">
        <strong class="ab-label">
          {language.t(incoming ? "orchestra.atlas.v2.board.in" : "orchestra.atlas.v2.board.out")}{" "}
          <span>
            {rows().length}
            {connectionQuery() && ` / ${all().length}`}
          </span>
        </strong>
        <For
          each={rows().slice(offset(), offset() + pageSize)}
          fallback={
            <small>
              {language.t(
                all().length
                  ? "orchestra.atlas.v2.filter.empty"
                  : incoming
                    ? "orchestra.atlas.v2.noConsumers"
                    : "orchestra.atlas.v2.noDependencies",
              )}
            </small>
          }
        >
          {([key, pairs]) => (
            <button
              class="ab-link"
              data-side={side}
              type="button"
              aria-pressed={neighbor() === key && sideOfSelection() === side}
              title={file() ? key : name(key)}
              onClick={(event) => {
                const inspector = event.currentTarget.closest(".ab-board")?.querySelector(".ab-inspector")
                if (neighbor() === key && sideOfSelection() === side) inspect()
                else inspect(key, side)
                inspector?.scrollIntoView({ block: "nearest" })
              }}
            >
              <strong>{name(key)}</strong>
              <small>
                {file()
                  ? (key.split("/").at(-2) ?? language.t("orchestra.atlas.v2.board.root"))
                  : board().groups.get(key)?.area
                    ? name(board().groups.get(key)!.area!)
                    : count(board().groups.get(key)!.files.length)}
              </small>
              <small class="ab-footer">
                {language.t("orchestra.atlas.exploration.canvas.connections")} · {pairs.length}
                <Icon name="chev" />
              </small>
            </button>
          )}
        </For>
        <Show when={rows().length > pageSize}>
          <div class="ab-pagination">
            <button
              type="button"
              disabled={!offset()}
              aria-label={language.t("orchestra.atlas.exploration.previous")}
              onClick={() => move(-pageSize)}
            >
              <Icon name="back" />
            </button>
            <small>
              {offset() + 1}
              {rows().length > offset() + 1 && `–${Math.min(offset() + pageSize, rows().length)}`} / {rows().length}
            </small>
            <button
              type="button"
              disabled={offset() + pageSize >= rows().length}
              aria-label={language.t("orchestra.atlas.exploration.next")}
              onClick={() => move(pageSize)}
            >
              <Icon name="arrow" />
            </button>
          </div>
        </Show>
      </div>
    )
  }
  return (
    <Show when={board().ordered.length}>
      <section class="ab-board" data-atlas-v2="project-board" aria-label={language.t("orchestra.atlas.v2.map.aria")}>
        <Show when={group()}>
          <div class="ab-head">
            <button type="button" onClick={() => focus()}>
              <Icon name="graph" />
              {language.t("orchestra.atlas.v2.board.project")}
            </button>
            <Show when={group()?.area}>
              {(area) => (
                <button type="button" onClick={() => focus(area())}>
                  <Icon name="chev" />
                  {name(area())}
                </button>
              )}
            </Show>
            <Show when={group()?.parentFeature}>
              {(feature) => (
                <button type="button" onClick={() => focus(feature())}>
                  <Icon name="chev" />
                  {name(feature())}
                </button>
              )}
            </Show>
            <Show when={group()}>
              {(g) => (
                <button type="button" onClick={() => focus(g().id)}>
                  <Icon name="chev" />
                  <Show when={g().area}>
                    <Icon name="stack" />
                  </Show>
                  {name(g().id)}
                </button>
              )}
            </Show>
            <Show when={file()}>
              {(id) => (
                <span>
                  <Icon name="chev" />
                  {name(id())}
                </span>
              )}
            </Show>
            <Show when={Math.max(links()?.incoming.size ?? 0, links()?.outgoing.size ?? 0) > pageSize}>
              <label class="ab-find ab-connection-filter">
                <Icon name="search" />
                <input
                  type="search"
                  aria-label={language.t("orchestra.atlas.v2.board.filterConnections")}
                  placeholder={language.t("orchestra.atlas.v2.board.filterConnections")}
                  value={ui.connection}
                  onInput={(event) => {
                    set({ connection: event.currentTarget.value, incoming: 0, outgoing: 0 })
                    if (selection() && !matchesConnection(neighbor())) inspect()
                  }}
                />
              </label>
            </Show>
            <small>
              {language.t(`orchestra.atlas.v2.coverage.${props.workspace.catalog.coverage.classification}`)}
            </small>
          </div>
        </Show>
        <Show
          when={group()}
          fallback={
            <Show
              when={props.query.trim()}
              fallback={
                <div class="ab-graph ab-groups" ref={(el) => createEffect(() => connect(el))}>
                  <svg class="ab-wires" aria-hidden="true" />
                  {areas(false)}
                  <div class="ab-center">
                    <span class="ab-label">{language.t("orchestra.atlas.v2.board.project")}</span>
                    <strong>
                      <Icon name="graph" />
                      {props.model.R.project}
                    </strong>
                    <small>
                      {count(board().membership.size)} ·{" "}
                      {language.t(`orchestra.atlas.v2.coverage.${props.workspace.catalog.coverage.classification}`)}
                    </small>
                    <Show when={contents().length > 8}>
                      <div class="ab-pagination">
                        <button
                          type="button"
                          disabled={!ui.page}
                          aria-label={language.t("orchestra.atlas.exploration.previous")}
                          onClick={() => set("page", (n) => n - 8)}
                        >
                          <Icon name="back" />
                        </button>
                        <small>
                          {ui.page + 1}–{ui.page + page().length} / {contents().length}
                        </small>
                        <button
                          type="button"
                          disabled={ui.page + 8 >= contents().length}
                          aria-label={language.t("orchestra.atlas.exploration.next")}
                          onClick={() => set("page", (n) => n + 8)}
                        >
                          <Icon name="arrow" />
                        </button>
                      </div>
                    </Show>
                  </div>
                  {areas(true)}
                </div>
              }
            >
              <div class="ab-results">
                <For
                  each={results().slice(0, ui.limit)}
                  fallback={<small>{language.t("orchestra.atlas.v2.filter.empty")}</small>}
                >
                  {(hit) => (
                    <button type="button" onClick={() => focus(hit.group, hit.file || undefined)}>
                      <Icon name={hit.file ? "fact" : "stack"} />
                      <span>
                        <strong>{name(hit.file || hit.group)}</strong>
                        <small>
                          {hit.file ||
                            board().groups.get(hit.group)?.path ||
                            count(board().groups.get(hit.group)!.files.length)}
                        </small>
                      </span>
                    </button>
                  )}
                </For>
                <Show when={results().length > ui.limit}>
                  <button type="button" onClick={() => set("limit", (n) => n + 24)}>
                    {language.plural("orchestra.atlas.v2.map.below", results().length - ui.limit, {
                      n: results().length - ui.limit,
                    })}
                  </button>
                </Show>
              </div>
            </Show>
          }
        >
          {(g) => (
            <div class="ab-layout">
              <div
                class="ab-graph"
                classList={{ "ab-structure": structural() }}
                ref={(el) => createEffect(() => connect(el))}
              >
                <svg class="ab-wires" aria-hidden="true" />
                <Show when={structural()} fallback={column(true)}>
                  {areas(false)}
                </Show>
                <div class="ab-center" aria-live="polite">
                  <span class="ab-label">{language.t("orchestra.atlas.v2.board.center")}</span>
                  <strong>
                    <Icon name={file() ? "fact" : "graph"} />
                    {name(file() ?? g().id)}
                  </strong>
                  <Show
                    when={file()}
                    fallback={
                      <>
                        <small>{g().owner}</small>
                        <Show when={g().path}>
                          {(path) => <span>{props.workspace.nodes.get(path())?.purpose?.text}</span>}
                        </Show>
                        <button
                          type="button"
                          class="ab-footer"
                          onClick={(event) => {
                            const layout = event.currentTarget.closest(".ab-layout")
                            if (selection()) inspect()
                            layout?.querySelector("input")?.focus()
                          }}
                        >
                          {count(g().files.length)}
                          <Icon name="chev" />
                        </button>
                      </>
                    }
                  >
                    {(id) => (
                      <>
                        <small title={id()}>{relative(id()).split("/").slice(0, -1).join("/") || name(g().id)}</small>
                        <span>{props.workspace.nodes.get(id())?.purpose?.text}</span>
                        <button type="button" onClick={() => props.onSelect(id())}>
                          {language.t("orchestra.atlas.v2.inspector")}
                          <Icon name="arrow" />
                        </button>
                      </>
                    )}
                  </Show>
                  <Show when={structural()}>
                    <small>{language.t("orchestra.atlas.v2.board.structure")}</small>
                    <Show when={contents().length > 8}>
                      <div class="ab-pagination">
                        <button
                          type="button"
                          disabled={!ui.page}
                          aria-label={language.t("orchestra.atlas.exploration.previous")}
                          onClick={() => set("page", (n) => n - 8)}
                        >
                          <Icon name="back" />
                        </button>
                        <small>
                          {ui.page + 1}–{ui.page + page().length} / {contents().length}
                        </small>
                        <button
                          type="button"
                          disabled={ui.page + 8 >= contents().length}
                          aria-label={language.t("orchestra.atlas.exploration.next")}
                          onClick={() => set("page", (n) => n + 8)}
                        >
                          <Icon name="arrow" />
                        </button>
                      </div>
                    </Show>
                  </Show>
                </div>
                <Show when={structural()} fallback={column(false)}>
                  {areas(true)}
                </Show>
              </div>
              <aside
                class="ab-inspector"
                ref={(el) =>
                  createEffect(() => {
                    selection()
                    links()
                    set("pairLimit", 12)
                    el.scrollTop = 0
                  })
                }
              >
                <Show when={selection()} keyed>
                  {(pairs) => (
                    <section class="ab-selection">
                      <div class="ab-label">
                        {language.t("orchestra.atlas.v2.board.direct")}
                        <button
                          type="button"
                          aria-label={language.t("orchestra.atlas.v2.inspector.close")}
                          onClick={() => inspect()}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                      <strong class="ab-title" aria-live="polite">
                        {name(neighbor())}
                      </strong>
                      <p>
                        {language.t("orchestra.atlas.v2.board.direction", {
                          source: sideOfSelection() === "incoming" ? name(neighbor()) : name(file() ?? g().id),
                          target: sideOfSelection() === "incoming" ? name(file() ?? g().id) : name(neighbor()),
                        })}
                      </p>
                      <button
                        class="ab-primary"
                        type="button"
                        onClick={() => (file() ? focus(board().detail.get(neighbor()), neighbor()) : focus(neighbor()))}
                      >
                        {language.t("orchestra.atlas.v2.board.focus")}
                        <Icon name="arrow" />
                      </button>
                      <div class="ab-label">
                        {language.t("orchestra.atlas.exploration.canvas.connections")} · {pairs.length}
                      </div>
                      <div class="ab-pairs">
                        <For each={pairs.slice(0, ui.pairLimit)}>
                          {(pair) => (
                            <div class="ab-pair" dir="ltr">
                              <button type="button" onClick={() => props.onSelect(pair.from)}>
                                <Icon name="fact" />
                                <span>
                                  <small>{language.t("orchestra.atlas.v2.board.source")}</small>
                                  <bdi title={pair.from}>{name(pair.from)}</bdi>
                                  <small dir="ltr" class="ab-directory">
                                    {pair.from.slice(0, pair.from.lastIndexOf("/") + 1)}
                                  </small>
                                </span>
                                <Icon name="chev" />
                              </button>
                              <button type="button" onClick={() => props.onSelect(pair.to)}>
                                <Icon name="fact" />
                                <span>
                                  <small>{language.t("orchestra.atlas.v2.board.out")}</small>
                                  <bdi title={pair.to}>{name(pair.to)}</bdi>
                                  <small dir="ltr" class="ab-directory">
                                    {pair.to.slice(0, pair.to.lastIndexOf("/") + 1)}
                                  </small>
                                </span>
                                <Icon name="chev" />
                              </button>
                            </div>
                          )}
                        </For>
                        <Show when={pairs.length > ui.pairLimit}>
                          <button type="button" onClick={() => set("pairLimit", (n) => n + 24)}>
                            {language.plural("orchestra.atlas.v2.map.below", pairs.length - ui.pairLimit, {
                              n: pairs.length - ui.pairLimit,
                            })}
                          </button>
                        </Show>
                      </div>
                    </section>
                  )}
                </Show>
                <Show when={!selection()}>
                  <strong class="ab-title">{name(g().id)}</strong>
                  <label class="ab-find">
                    <Icon name="search" />
                    <input
                      type="search"
                      aria-label={language.t("orchestra.atlas.v2.filter")}
                      placeholder={language.t("orchestra.atlas.v2.board.search")}
                      value={ui.search}
                      onInput={(e) => set({ search: e.currentTarget.value, limit: 12 })}
                    />
                  </label>
                  <div class="ab-files">
                    <Show when={parts()}>
                      {(items) => (
                        <For each={items().slice(0, ui.limit)}>
                          {(item) => (
                            <button class="ab-part" type="button" title={item.path} onClick={() => focus(item.id)}>
                              <Icon name="stack" />
                              <span>
                                <strong>{name(item.id)}</strong>
                                <small>{count(item.files.length)}</small>
                              </span>
                              <Icon name="chev" />
                            </button>
                          )}
                        </For>
                      )}
                    </Show>
                    <Show when={!parts()}>
                      <For
                        each={matches().slice(0, ui.limit)}
                        fallback={<small>{language.t("orchestra.atlas.v2.filter.empty")}</small>}
                      >
                        {(id) => (
                          <button
                            type="button"
                            aria-pressed={file() === id}
                            title={id}
                            onClick={() => focus(board().detail.get(id), id)}
                          >
                            <Icon name="fact" />
                            <code dir="ltr">{relative(id)}</code>
                          </button>
                        )}
                      </For>
                    </Show>
                    <Show when={(parts() ?? matches()).length > ui.limit}>
                      <button type="button" onClick={() => set("limit", (n) => n + 24)}>
                        {language.plural("orchestra.atlas.v2.map.below", (parts() ?? matches()).length - ui.limit, {
                          n: (parts() ?? matches()).length - ui.limit,
                        })}
                      </button>
                    </Show>
                  </div>
                </Show>
              </aside>
            </div>
          )}
        </Show>
      </section>
    </Show>
  )
}
