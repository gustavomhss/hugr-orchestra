import { createEffect, createMemo, createUniqueId, For, Show, type Accessor, type JSX } from "solid-js"
import { createStore } from "solid-js/store"

/** One selected record owns the reader. The compact select keeps that reader usable at browser zoom. */
export function MaestroRecordBrowser<T extends { key: string }>(props: {
  records: readonly T[]
  label: string
  title: (record: T) => string
  meta: (record: T) => JSX.Element
  children: (record: Accessor<T>) => JSX.Element
}) {
  const id = createUniqueId()
  const [state, setState] = createStore({ key: "" })
  const byKey = createMemo(() => new Map(props.records.map((record) => [record.key, record])))
  let list: HTMLElement | undefined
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
  let reader: HTMLDivElement | undefined
  const select = (key: string) => {
    setState("key", key)
    if (reader) reader.scrollTop = 0
  }
  return (
    <div class="maestro-record-browser">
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
                    onClick={() => select(key)}
                  >
                    <span class="maestro-record-list-title" dir="auto">
                      {props.title(record())}
                    </span>
                    <span class="maestro-record-list-meta">{props.meta(record())}</span>
                  </button>
                </li>
              )
            }}
          </For>
        </ul>
      </nav>
      <label class="maestro-record-select">
        <span id={`${id}-label`}>{props.label}</span>
        <select
          aria-labelledby={`${id}-label`}
          value={selected()?.key}
          onChange={(event) => select(event.currentTarget.value)}
        >
          <For each={props.records}>{(record) => <option value={record.key}>{props.title(record)}</option>}</For>
        </select>
      </label>
      <div class="orchestra-governance-scroll" id={`${id}-reader`} ref={reader}>
        <Show when={selected()?.key} keyed>
          {(key) => props.children(() => byKey().get(key) ?? props.records[0]!)}
        </Show>
      </div>
    </div>
  )
}
