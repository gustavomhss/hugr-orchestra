import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { MxBadge } from "../kit"
import { clock, inTab, listStatus, minutes, num, type Summary, type Tab } from "./model"
import { Glyph, Note } from "./parts"
import type { useFlight } from "./run"
import type { Meetings } from "./source"

const tabs = ["all", "week", "open"] as const
const pageSize = 25

// Past meetings, newest first. Search and person go to the server; the tabs narrow what is already loaded.
export function MeetingList(props: { meetings: Meetings | undefined; flight: ReturnType<typeof useFlight>; open: (id: string) => void }) {
  const language = useLanguage()
  const t = language.t
  const [store, setStore] = createStore({
    query: "",
    person: "",
    tab: "all" as Tab,
    items: [] as readonly Summary[],
    next: undefined as string | null | undefined,
    loading: true,
    failed: false,
    paging: false,
    moreFailed: false,
  })
  const [typed, setTyped] = createSignal("")
  const [revision, setRevision] = createSignal(0)
  let requestVersion = 0
  let pagination: AbortController | undefined
  onCleanup(() => { requestVersion++; pagination?.abort() })
  let searchInput: HTMLInputElement | undefined
  const clearSearch = () => {
    setTyped("")
    searchInput?.focus()
  }

  // Typing waits a beat so every key press is not a request.
  createEffect(() => {
    const value = typed()
    const timer = setTimeout(() => setStore("query", value), 250)
    onCleanup(() => clearTimeout(timer))
  })

  createEffect(() => {
    const source = props.meetings
    const query = store.query
    const person = store.person
    revision()
    const version = ++requestVersion
    pagination?.abort()
    pagination = undefined
    const abort = new AbortController()
    onCleanup(() => abort.abort())
    if (!source) return setStore({ items: [], next: undefined, loading: false, failed: false, paging: false, moreFailed: false })
    setStore({ loading: true, failed: false, paging: false, moreFailed: false, next: undefined })
    source
      .list({ query: query || undefined, person: person || undefined, limit: pageSize }, abort.signal)
      .then((page) => {
        if (!abort.signal.aborted && version === requestVersion) setStore({ items: page.items, next: page.next, loading: false })
      })
      .catch(() => { if (!abort.signal.aborted && version === requestVersion) setStore({ loading: false, failed: true }) })
  })

  const more = async () => {
    const source = props.meetings
    const cursor = store.next
    if (!source || !cursor || store.loading || store.paging || typed() !== store.query) return
    const version = requestVersion
    const abort = new AbortController()
    pagination = abort
    setStore({ paging: true, moreFailed: false })
    await source
      .list({ query: store.query || undefined, person: store.person || undefined, limit: pageSize, before: cursor }, abort.signal)
      .then((page) => {
        if (abort.signal.aborted || version !== requestVersion) return
        const seen = new Set(store.items.map((item) => item.id))
        setStore({ items: [...store.items, ...page.items.filter((item) => !seen.has(item.id))], next: page.next, paging: false })
      })
      .catch(() => { if (!abort.signal.aborted && version === requestVersion) setStore({ paging: false, moreFailed: true }) })
  }

  const now = Date.now()
  const shown = createMemo(() => store.loading || typed() !== store.query ? [] : store.items.filter((item) => inTab(item, store.tab, now)))
  const people = createMemo(() => [...new Map(store.items.flatMap((item) => item.people).map((person) => [person.id, person])).values()])
  const when = (time: number) =>
    new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(time)

  return (
    <>
      <div class="mx-toolbar fe-toolbar">
        <div class="fe-tabs" role="group" aria-label={t("orchestra.flightEngineer.meetings.filters")}>
          <For each={tabs}>
            {(tab) => (
              <button type="button" aria-pressed={store.tab === tab} onClick={() => setStore("tab", tab)}>
                {t(`orchestra.flightEngineer.meetings.tab.${tab}`)}
              </button>
            )}
          </For>
        </div>
        <label class="fe-search">
          <Glyph name="search" />
          <input
            ref={searchInput}
            type="search"
            dir="auto"
            placeholder={t("orchestra.flightEngineer.meetings.search")}
            aria-label={t("orchestra.flightEngineer.meetings.search")}
            value={typed()}
            onInput={(event) => setTyped(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.isComposing || !typed()) return
              event.preventDefault()
              event.stopPropagation()
              clearSearch()
            }}
          />
        </label>
        <Show when={typed()}>
          <button type="button" class="mx-btn fe-clear-search" onClick={clearSearch}>{t("common.clear")}</button>
        </Show>
        <Show when={people().length > 0 || store.person}>
          <select
            class="fe-select"
            aria-label={t("orchestra.flightEngineer.meetings.person")}
            value={store.person}
            onChange={(event) => setStore("person", event.currentTarget.value)}
          >
            <option value="">{t("orchestra.flightEngineer.meetings.anyone")}</option>
            <Show when={store.person && !people().some((person) => person.id === store.person)}>
              <option value={store.person} dir="auto">{store.person}</option>
            </Show>
            <For each={people()}>{(person) => <option value={person.id} dir="auto">{person.name}</option>}</For>
          </select>
        </Show>
      </div>

      <Show when={props.meetings} fallback={<Note>{t("orchestra.flightEngineer.meetings.noProject")}</Note>}>
        <Show when={!store.failed} fallback={<div class="fe-meeting-error" role="alert"><Note tone="bad">{t("orchestra.flightEngineer.meetings.failed")}</Note><button type="button" class="mx-btn" onClick={() => setRevision((value) => value + 1)}>{t("common.retry")}</button></div>}>
          <Show
            when={shown().length > 0}
            fallback={
              <p class="mx-empty" role="status">
                {store.loading || typed() !== store.query ? t("orchestra.flightEngineer.meetings.loading") : t("orchestra.flightEngineer.meetings.empty")}
              </p>
            }
          >
            <div class="mx-table fe-table" role="list" aria-busy={store.paging} aria-label={t("orchestra.flightEngineer.meetings.title")} onKeyDown={(event) => {
              if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
              if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
              const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".fe-table-row")]
              const index = rows.findIndex((row) => row === document.activeElement)
              if (index < 0) return
              const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))
              event.preventDefault()
              rows[next]?.focus()
            }}>
              <div class="fe-table-head" aria-hidden="true">
                <span>{t("orchestra.flightEngineer.meetings.col.meeting")}</span>
                <span />
                <span>{t("orchestra.flightEngineer.meetings.col.length")}</span>
                <span>{t("orchestra.flightEngineer.meetings.col.answers")}</span>
              </div>
              <For each={shown()}>
                {(meeting) => {
                  const status = () => listStatus(meeting)
                  return (
                    <div role="listitem" class="fe-table-item">
                    <button type="button" class="fe-table-row" onClick={() => props.open(meeting.id)}>
                      <span class="fe-cell-main">
                        <strong dir="auto" title={meeting.title}>{meeting.title}</strong>
                        <small title={meeting.people.map((person) => person.name).join(", ")}>
                          <time dateTime={new Date(num(meeting.startedAt)).toISOString()}>{when(num(meeting.startedAt))}</time>
                          {meeting.people.length > 0 ? " · " : ""}<bdi>{meeting.people.map((person) => person.name).join(", ")}</bdi>
                        </small>
                      </span>
                      <span class="fe-cell-badge">
                        <Show when={status() === "recording"}>
                          <MxBadge tone="bad">{t("orchestra.flightEngineer.recording")}</MxBadge>
                        </Show>
                        <Show when={status() === "open"}>
                          <MxBadge>{language.plural("orchestra.flightEngineer.meetings.open", num(meeting.counts.openCommitments))}</MxBadge>
                        </Show>
                        <Show when={status() === "ended"}>
                          <MxBadge>{t("orchestra.flightEngineer.meetings.ended")}</MxBadge>
                        </Show>
                      </span>
                      <span class="fe-num">
                        <span class="fe-cell-label">{t("orchestra.flightEngineer.meetings.col.length")}</span>
                        <Show
                          when={status() === "recording"}
                          fallback={t("orchestra.flightEngineer.minutes", { count: minutes(meeting) ?? 0 })}
                        >
                          {props.flight.store.run.running ? clock(props.flight.elapsed()) : "—"}
                        </Show>
                      </span>
                      <span class="fe-num"><span class="fe-cell-label">{t("orchestra.flightEngineer.meetings.col.answers")}</span>{num(meeting.counts.answers)}</span>
                    </button>
                    </div>
                  )
                }}
              </For>
            </div>
          </Show>
            <Show when={store.moreFailed}><p class="mx-error" role="alert">{t("orchestra.flightEngineer.meetings.failed")}</p></Show>
            <Show when={!store.loading && typed() === store.query && store.next}>
              <div class="fe-more">
                <button type="button" class="mx-btn" disabled={store.loading || store.paging} aria-busy={store.paging} onClick={() => void more()}>
                  {t(store.moreFailed ? "common.retry" : "orchestra.flightEngineer.meetings.more")}
                </button>
              </div>
            </Show>
        </Show>
      </Show>
    </>
  )
}
