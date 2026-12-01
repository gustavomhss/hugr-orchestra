import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { createStore, reconcile, unwrap } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { answered, inbox, options, refusal, waits, type Activity, type Page, type Snapshot } from "./model"
import type { createReplyDrafts } from "./reply-drafts"

// The Needs-you inbox (MOCKS.md v6-inbox, J4): every open question across projects, oldest first. The focused one is
// open; 1-9 answer it (Maestro's recommendation is always 1), J and K move, and answers go through the same route as
// the board's Ask card.
export function Inbox(props: { replies: ReturnType<typeof createReplyDrafts>; focus?: { key: string; id: string }; onOpen: (key: string) => void; onClose: () => void }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const t = language.t
  const api = () => sdk().orchestra["server.board"]
  const [store, setStore] = createStore({
    snapshots: undefined as readonly Snapshot[] | undefined,
    loading: true,
    failed: false,
    activityLoading: true,
    activityFailed: false,
    activity: [] as { key: string; rows: readonly Activity[]; labels: Record<string, string> }[],
    busy: false,
    failure: undefined as string | undefined,
  })
  const [focused, setFocused] = createSignal<string | undefined>(props.focus ? JSON.stringify([props.focus.key, props.focus.id]) : undefined)
  const [filter, setFilter] = createSignal<string | undefined>(props.focus?.key)
  let root: HTMLElement | undefined
  let controller: AbortController | undefined
  let historyController: AbortController | undefined
  let historyFailures = new Map<string, { activity: boolean; issues: number[] }>()
  let disposed = false
  onCleanup(() => { disposed = true; controller?.abort(); historyController?.abort() })

  const loadHistory = async (keys: readonly string[], signal: AbortSignal, retry = false) => {
    const client = api()
    const now = Date.now()
    const activity = await Promise.allSettled(keys.map(async (key) => {
      const previous = store.activity.find((entry) => entry.key === key)
      const failure = retry ? historyFailures.get(key) : undefined
      // If only option labels failed, the acknowledged activity does not need another request.
      const rows = failure && !failure.activity && previous ? previous.rows : await client.activity({ key }, { signal })
      const issues = failure && !failure.activity ? failure.issues
        : [...new Set(answered(rows, now).flatMap((entry) => (entry.issue === null ? [] : [entry.issue])))].slice(0, 10)
      const pages = await Promise.allSettled(issues.map((number) => client.issue({ key, number: String(number) }, { signal })))
      const labels = Object.fromEntries(pages.flatMap((page) => page.status === "fulfilled" ? optionLabels(page.value) : []))
      return {
        value: { key, rows, labels: { ...previous?.labels, ...labels } },
        issues: pages.flatMap((page, index) => {
          if (page.status === "fulfilled") return []
          if (!signal.aborted) console.error("failed to read answered question", page.reason)
          return [issues[index]!]
        }),
      }
    }))
    if (signal.aborted) return
    const next = new Map(historyFailures)
    const rows = activity.flatMap((result, index) => {
      const key = keys[index]!
      next.delete(key)
      if (result.status === "fulfilled") {
        if (result.value.issues.length) next.set(key, { activity: false, issues: result.value.issues })
        return [result.value.value]
      }
      console.error("failed to refresh Needs you history", result.reason)
      next.set(key, { activity: true, issues: [] })
      const previous = store.activity.find((entry) => entry.key === key)
      return previous ? [previous] : []
    })
    historyFailures = next
    // These rows identify projects by key, not id. Matching by index would rewrite a retained project's
    // reactive rows while moving it behind a successful peer, erasing its acknowledged history.
    setStore("activity", reconcile([...store.activity.filter((entry) => !keys.includes(entry.key)), ...rows], { key: "key" }))
    setStore({ activityLoading: false, activityFailed: next.size > 0 })
  }

  const retryHistory = async (button: HTMLButtonElement) => {
    if (store.loading || store.activityLoading) return
    historyController?.abort()
    const current = new AbortController()
    historyController = current
    let ownsFocus = document.activeElement === button
    document.addEventListener("focusin", (event) => {
      if (event.target !== button && event.target !== document.body) ownsFocus = false
    }, { signal: current.signal })
    setStore("activityLoading", true)
    try {
      await loadHistory([...historyFailures.keys()], current.signal, true)
      if (!current.signal.aborted && !store.activityFailed && ownsFocus
        && (document.activeElement === button || document.activeElement === document.body)) {
        (root?.querySelector<HTMLElement>(".board-inbox-done summary")
          ?? root?.querySelector<HTMLElement>("#board-inbox-title"))?.focus()
      }
    } finally {
      current.abort()
    }
  }

  // One read per project; the answered list needs each project's activity and the issue pages that name the options.
  const load = async () => {
    controller?.abort()
    historyController?.abort()
    const current = new AbortController()
    controller = current
    const signal = current.signal
    setStore({ loading: true, activityLoading: true })
    const list = await api().list({}, { signal }).catch((error: unknown) => {
      if (!signal.aborted) console.error("failed to load Needs you projects", error)
      return undefined
    })
    if (signal.aborted) return
    if (!list) return setStore({ failed: true, loading: false, activityLoading: false })
    const snapshots = await Promise.allSettled(list.map((item) => api().get({ key: item.project.key }, { signal })))
    if (signal.aborted) return
    setStore("snapshots", reconcile(snapshots.flatMap((item, index) => {
      if (item.status === "fulfilled") return [item.value]
      console.error("failed to refresh Needs you project", item.reason)
      const previous = store.snapshots?.find((snapshot) => snapshot.project.key === list[index]?.project.key)
      // A reordered list must not mutate a retained proxy before reconcile reaches its new index.
      return previous ? [structuredClone(unwrap(previous))] : []
    })))
    // A project whose snapshot failed may hold open questions, so an empty inbox cannot read as "nothing waiting".
    setStore({ failed: snapshots.some((item) => item.status === "rejected"), loading: false })
    const keys = list.map((item) => item.project.key)
    historyFailures = new Map([...historyFailures].filter(([key]) => keys.includes(key)))
    setStore("activity", (entries) => entries.filter((entry) => keys.includes(entry.key)))
    await loadHistory(keys, signal)
  }
  onMount(() => void load())
  onCleanup(
    sdk().event.listen((event) => {
      if ((event.details as { type: string }).type === "board.changed") void load()
    }),
  )

  const all = createMemo(() => inbox(store.snapshots ?? []))
  const items = createMemo(() => all().filter((item) => !filter() || item.key === filter()))
  const keys = createMemo(() => [...new Set(all().map((item) => item.key))])
  const identity = (key: string, id: string) => JSON.stringify([key, id])
  const current = () => items().find((item) => identity(item.key, item.question.id) === focused()) ?? items()[0]
  const done = createMemo(() =>
    store.activity
      .flatMap((project) => answered(project.rows, Date.now()).map((entry) => ({ ...entry, key: project.key, labels: project.labels })))
      .sort((a, b) => b.at - a.at),
  )
  const ago = (value: number) => {
    const minutes = Math.max(1, Math.round((Date.now() - value) / 60000))
    if (minutes < 60) return t("orchestra.board.inbox.minutes", { count: minutes })
    if (minutes < 60 * 48) return t("orchestra.board.inbox.hours", { count: Math.round(minutes / 60) })
    return t("orchestra.board.inbox.days", { count: Math.round(minutes / 1440) })
  }
  const date = (value: number) => new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric" }).format(value)

  const answer = (key: string, id: string, option: string) => {
    if (store.busy) return
    const sent = props.replies.capture(key, id)
    setStore({ busy: true, failure: undefined })
    return api()
      .answer({ key, id, option, text: sent.text.trim() || undefined })
      .then(
        () => {
          // The shared Board draft still needs its acknowledgment after this view has left.
          props.replies.acknowledge(sent)
          if (disposed) return
          setStore({ busy: false })
          void load()
        },
        (error: unknown) => {
          if (disposed) return
          setStore({ busy: false, failure: refusal(error) ?? t("orchestra.board.write.failed") })
        },
      )
  }
  const move = (delta: number) => {
    const index = items().findIndex((item) => item === current())
    const next = items()[Math.min(items().length - 1, Math.max(0, index + delta))]
    if (!next) return
    setFocused(identity(next.key, next.question.id))
    requestAnimationFrame(() => [...(root?.querySelectorAll<HTMLElement>("[data-question]") ?? [])]
      .find((item) => item.dataset.question === next.question.id && item.dataset.project === next.key)?.focus())
  }
  const keydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") return (event.preventDefault(), props.onClose())
    if ((event.target as HTMLElement).closest("input, textarea, [contenteditable]")) return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === "j" || key === "arrowdown") return (event.preventDefault(), move(1))
    if (key === "k" || key === "arrowup") return (event.preventDefault(), move(-1))
    const item = current()
    const choice = /^[1-9]$/.test(key) && item ? options(item.question)[Number(key) - 1] : undefined
    if (item && choice) return (event.preventDefault(), void answer(item.key, item.question.id, choice.id))
  }

  return (
    <section class="board-page board-inbox" aria-labelledby="board-inbox-title" ref={root} onKeyDown={keydown}>
      <nav class="board-crumb" aria-label={t("orchestra.board.crumb")}>
        <button type="button" class="mx-link" onClick={props.onClose}>
          {t("orchestra.board.title")}
        </button>
        <span aria-hidden="true">/</span>
        <span>{t("orchestra.board.ask.title")}</span>
      </nav>
      <header class="board-head">
        <div>
          <div class="board-title-row">
            <h1 id="board-inbox-title" tabindex={-1}>{t("orchestra.board.ask.title")}</h1>
            <span class="board-chip board-ask-count" role="status">
              {store.loading ? t("orchestra.board.loading") : store.failed ? t("orchestra.board.inbox.partial") : t("orchestra.board.inbox.open", { count: all().length })}
            </span>
          </div>
          <p class="board-sub">
            <Show when={!store.loading && !store.failed} fallback={t(store.loading ? "orchestra.board.inbox.checking" : "orchestra.board.inbox.incomplete")}>
              <Show when={all()[0]} fallback={t("orchestra.board.inbox.none")}>
                {(oldest) => t("orchestra.board.inbox.oldest", { ago: ago(oldest().question.timeCreated) })}
              </Show>
            </Show>
          </p>
        </div>
      </header>
      <Show when={keys().length > 1}>
        <div class="board-intake-themes" role="group" aria-label={t("orchestra.board.inbox.filter")}>
          <button type="button" class="board-chip board-intake-theme" aria-pressed={!filter()} onClick={() => setFilter(undefined)}>
            {t("orchestra.board.inbox.all")}
            <b>{all().length}</b>
          </button>
          <For each={keys()}>
            {(key) => (
              <button type="button" class="board-chip board-intake-theme" aria-pressed={filter() === key} onClick={() => setFilter(key)}>
                <span class="board-mono">{key}</span>
                <b>{all().filter((item) => item.key === key).length}</b>
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={store.failure}>
        {(failure) => (
          <p class="mx-error" role="alert">
            {failure()}
          </p>
        )}
      </Show>
      <div class="board-top board-inbox-body">
        <div class="board-inbox-list">
          <Show when={store.failed}>
            <div class="mx-empty" role="alert">
              <strong>{t("orchestra.board.listFailed")}</strong>
              <button type="button" class="mx-btn" disabled={store.loading} onClick={() => void load()}>
                {t("orchestra.board.retry")}
              </button>
            </div>
          </Show>
          <Show when={!store.snapshots && !store.failed}>
            <p class="board-quiet board-loading">{t("orchestra.board.loading")}</p>
          </Show>
          <Show when={store.snapshots && !store.loading && !store.failed && items().length === 0}>
            <div class="mx-empty">
              <strong>{t("orchestra.board.inbox.clear")}</strong>
            </div>
          </Show>
          <For each={items()}>
            {(item) => {
              const open = () => current() === item
              return (
                <article
                  class="board-ask board-inbox-item"
                  data-question={item.question.id}
                  data-project={item.key}
                  data-open={open()}
                  tabindex={open() ? 0 : -1}
                  onFocusIn={() => setFocused(identity(item.key, item.question.id))}
                  onClick={() => setFocused(identity(item.key, item.question.id))}
                >
                  <div class="board-ask-kicker">
                    <span>
                      {item.project}
                      <Show when={item.issue}>
                        {(issue) => <span class="board-mono"> · {issue().ref}</span>}
                      </Show>
                    </span>
                    <span>{t("orchestra.board.inbox.asked", { ago: ago(item.question.timeCreated) })}</span>
                  </div>
                  <p class="board-ask-text">{item.question.text}</p>
                  <Show
                    when={open()}
                    fallback={
                      <p class="board-quiet">
                        {t("orchestra.board.inbox.recommends", {
                          option: item.question.options.find((option) => option.id === item.question.recommended)?.label ?? "",
                        })}
                      </p>
                    }
                  >
                    <div class="board-meta">
                      <Show when={item.issue?.paused}>
                        <span class="board-held-note">{t("orchestra.board.inbox.paused", { ref: item.issue?.ref ?? "" })}</span>
                      </Show>
                      <Show when={item.blocks.length > 0}>
                        <span>{t("orchestra.board.inbox.blocks", { refs: item.blocks.join(", ") })}</span>
                      </Show>
                      <Show when={item.targetDate}>
                        {(target) => <span>{t("orchestra.board.target", { date: date(target()) })}</span>}
                      </Show>
                    </div>
                    <Show when={item.question.costOfWaiting}>
                      {(cost) => (
                        <p class="board-inbox-cost">
                          <b>{t("orchestra.board.inbox.cost")}</b> {cost()}
                        </p>
                      )}
                    </Show>
                  </Show>
                  <ul class="board-ask-options">
                    <For each={options(item.question)}>
                      {(option, index) => (
                        <li>
                          <button
                            type="button"
                            class="board-option"
                            data-recommended={option.id === item.question.recommended}
                            disabled={store.busy}
                            onClick={(event) => {
                              event.stopPropagation()
                              void answer(item.key, item.question.id, option.id)
                            }}
                          >
                            <Show when={open()}>
                              <kbd>{index() + 1}</kbd>
                            </Show>
                            {option.label}
                            <Show when={open() && option.consequence}>
                              <small class="board-quiet">{option.consequence}</small>
                            </Show>
                          </button>
                        </li>
                      )}
                    </For>
                  </ul>
                  <Show when={open()}>
                    <div class="board-add">
                      <input
                        class="board-input board-inbox-draft"
                        value={props.replies.read(item.key, item.question.id)}
                        placeholder={t("orchestra.board.inbox.draft")}
                        aria-label={t("orchestra.board.inbox.draft")}
                        onInput={(event) => props.replies.edit(item.key, item.question.id, event.currentTarget.value)}
                      />
                      <button type="button" class="mx-link" onClick={() => props.onOpen(item.key)}>
                        {t("orchestra.board.inbox.board")}
                      </button>
                    </div>
                  </Show>
                </article>
              )
            }}
          </For>
          <Show when={store.activityFailed}>
            <div class="mx-error" role="alert">
              <p>{t("orchestra.board.inbox.historyFailed")}</p>
              <button type="button" class="mx-btn" disabled={store.activityLoading || store.loading} onClick={(event) => void retryHistory(event.currentTarget)}>
                {t("orchestra.board.retry")}
              </button>
            </div>
          </Show>
          <Show when={store.activityLoading && done().length === 0}>
            <p class="board-quiet" role="status">{t("orchestra.board.inbox.historyLoading")}</p>
          </Show>
          <Show when={done().length > 0}>
            <details class="board-sec board-inbox-done">
              <summary>
                <h3>{language.plural("orchestra.board.inbox.answered", done().length)}</h3>
              </summary>
              <ul class="board-activity">
                <For each={done()}>
                  {(entry) => (
                    <li>
                      <span>
                        <span class="board-mono">{entry.key}</span> {entry.question ?? ""}
                        <br />
                        <b>{t("orchestra.board.inbox.you", { option: entry.labels[`${entry.ask}:${entry.option}`] ?? entry.option ?? "" })}</b>
                        <Show when={entry.next?.reason}>{(reason) => <span class="board-quiet"> · {reason()}</span>}</Show>
                      </span>
                      <span class="board-quiet">{date(entry.at)}</span>
                    </li>
                  )}
                </For>
              </ul>
            </details>
          </Show>
        </div>
        <aside class="board-brief board-inbox-side" aria-labelledby="board-inbox-waits">
          <h3 id="board-inbox-waits" class="board-sec-title">
            {t("orchestra.board.inbox.waits")}
          </h3>
          <ul class="board-inbox-waits">
            <For each={waits(store.snapshots ?? [])} fallback={<li class="board-quiet">{t(store.loading ? "orchestra.board.inbox.checking" : store.failed ? "orchestra.board.inbox.incomplete" : "orchestra.board.inbox.none")}</li>}>
              {(wait) => (
                <li>
                  <button type="button" class="mx-link" onClick={() => props.onOpen(wait.key)}>
                    {wait.project}
                  </button>
                  <span class="board-quiet">
                    {language.plural("orchestra.board.project.questions", wait.questions)}
                    <Show when={wait.held > 0}> · {language.plural("orchestra.board.inbox.held", wait.held)}</Show>
                    <Show when={wait.targetDate}>{(target) => <> · {t("orchestra.board.target", { date: date(target()) })}</>}</Show>
                  </span>
                </li>
              )}
            </For>
          </ul>
          <p class="board-quiet">{t("orchestra.board.inbox.how")}</p>
          <p class="board-quiet board-inbox-keys">
            <kbd>1</kbd>–<kbd>9</kbd> {t("orchestra.board.inbox.keyAnswer")} · <kbd>J</kbd>
            <kbd>K</kbd> {t("orchestra.board.inbox.keyMove")} · <kbd>Esc</kbd> {t("orchestra.board.inbox.keyBack")}
          </p>
        </aside>
      </div>
    </section>
  )
}

// Answer rows store the option id; the issue page's questions carry the labels, keyed per question.
function optionLabels(page: Page) {
  return page.questions.flatMap((question) => question.options.map((option) => [`${question.id}:${option.id}`, option.label] as const))
}
