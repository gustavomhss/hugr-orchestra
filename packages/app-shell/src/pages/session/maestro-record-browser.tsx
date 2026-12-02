import {
  createEffect,
  createMemo,
  createUniqueId,
  For,
  onCleanup,
  onMount,
  Show,
  type Accessor,
  type JSX,
} from "solid-js"
import { createStore } from "solid-js/store"

/** Keep one reader alive while the compact layout moves between its list and detail. */
export function MaestroRecordBrowser<T extends { key: string }>(props: {
  records: readonly T[]
  label: string
  backLabel?: string
  title: (record: T) => string
  meta: (record: T) => JSX.Element
  leading?: (record: T) => JSX.Element
  state?: (record: T) => string
  children: (record: Accessor<T>) => JSX.Element
}) {
  const id = createUniqueId()
  const [state, setState] = createStore({ key: "", detail: false })
  const byKey = createMemo(() => new Map(props.records.map((record) => [record.key, record])))
  let list: HTMLElement | undefined
  let browser: HTMLDivElement | undefined
  let reader: HTMLDivElement | undefined
  const compact = () => !!browser && getComputedStyle(browser).getPropertyValue("--maestro-compact").trim() === "1"
  const keys = createMemo(() => {
    const keys = props.records.map((record) => record.key)
    const focused = list && document.activeElement
    // Capture before the keyed DOM moves; moving an existing row can blur its focused button.
    if (focused && focused instanceof HTMLElement && list?.contains(focused))
      queueMicrotask(() => {
        if (document.activeElement === document.body && focused.isConnected && list?.contains(focused))
          focused.focus({ preventScroll: true })
      })
    return keys
  })
  // Pin the initial item as well as explicit selections; new work must not replace a reader in use.
  createEffect(() => {
    if (byKey().has(state.key)) return
    setState("key", props.records[0]?.key ?? "")
  })
  const selected = createMemo(() => byKey().get(state.key) ?? props.records[0])
  const select = (key: string) => {
    const changed = state.key !== key
    setState({ key, detail: true })
    if (changed && reader) reader.scrollTop = 0
    if (compact()) queueMicrotask(() => reader?.focus({ preventScroll: true }))
  }
  const back = () => {
    setState("detail", false)
    queueMicrotask(() =>
      list?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }),
    )
  }
  onMount(() => {
    if (!browser || typeof ResizeObserver === "undefined") return
    const resize = new ResizeObserver(() => {
      if (compact() && state.detail && list?.contains(document.activeElement)) reader?.focus({ preventScroll: true })
    })
    resize.observe(browser)
    onCleanup(() => resize.disconnect())
  })
  return (
    <div class="maestro-record-browser" data-detail={state.detail} ref={browser}>
      <nav class="maestro-record-list" aria-label={props.label} ref={list}>
        <h3>{props.label}</h3>
        <ul>
          <For each={keys()}>
            {(key) => {
              const record = () => byKey().get(key)!
              return (
                <li>
                  <button
                    type="button"
                    aria-pressed={selected()?.key === key}
                    aria-controls={`${id}-reader`}
                    data-state={props.state?.(record())}
                    onClick={() => select(key)}
                  >
                    <Show when={props.leading}>
                      {(leading) => <span class="maestro-record-list-leading">{leading()(record())}</span>}
                    </Show>
                    <span class="maestro-record-list-content">
                      <span class="maestro-record-list-title" dir="auto">
                        {props.title(record())}
                      </span>
                      <span class="maestro-record-list-meta">{props.meta(record())}</span>
                    </span>
                    <svg class="maestro-record-chevron" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m6 4 4 4-4 4" />
                    </svg>
                  </button>
                </li>
              )
            }}
          </For>
        </ul>
      </nav>
      <div
        class="orchestra-governance-scroll"
        id={`${id}-reader`}
        role="region"
        aria-label={selected() && props.title(selected()!)}
        tabIndex={-1}
        ref={reader}
      >
        <button type="button" class="maestro-record-back" onClick={back}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13 8H3m4-4L3 8l4 4" />
          </svg>
          {props.backLabel ?? props.label}
        </button>
        <Show when={selected()?.key} keyed>
          {(key) => props.children(() => byKey().get(key) ?? props.records[0]!)}
        </Show>
      </div>
    </div>
  )
}
