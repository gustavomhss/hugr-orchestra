import type { ActivityMove } from "@orchestra/schema/activity-move"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { useLanguage } from "@/context/language"
import type { Platform } from "@/context/platform"

export function ActivityMoveView(props: { query: string; scope: () => string | undefined; platform: Platform; language: ReturnType<typeof useLanguage> }) {
  const [state, setState] = createStore({ snapshot: undefined as ActivityMove.Snapshot | undefined,
    receipt: undefined as ActivityMove.Receipt | undefined, busy: false, failed: false, unconfirmed: false })
  const [pages, setPages] = createSignal<(string | undefined)[]>([undefined])
  let revision = 0
  const scope = props.scope
  const supported = () => props.platform.platform === "desktop" && props.platform.os === "linux" && Boolean(props.platform.activityMoveState && props.platform.activityMoveItem)
  const items = createMemo(() => (state.snapshot?.items ?? []).filter((item) =>
    `${item.id} ${item.registrationID} ${item.hash} ${item.state}`.toLowerCase().includes(props.query.trim().toLowerCase())))
  async function refresh(target = pages()) {
    const url = scope()
    const read = props.platform.activityMoveState
    if (!url || !read || !supported()) return
    const id = ++revision
    setState({ busy: true, failed: false })
    const snapshot = await read(url, target.at(-1)).catch(() => undefined)
    if (revision !== id || scope() !== url) return
    setState({ busy: false, failed: !snapshot, ...(snapshot ? { snapshot } : {}) })
    if (snapshot) setPages(target)
  }
  async function act(item: ActivityMove.Item, direction: ActivityMove.Direction) {
    const url = scope()
    const perform = props.platform.activityMoveItem
    if (!url || !perform || state.busy || state.failed) return
    const id = ++revision
    setState({ busy: true, unconfirmed: false, receipt: undefined })
    const result = await perform(url, { target: { id: item.id, generation: item.generation }, direction }).catch(() => undefined)
    if (revision !== id || scope() !== url) return
    setState({ busy: false, unconfirmed: result === "unconfirmed" || !result,
      receipt: result && result !== "unconfirmed" ? result : undefined })
    await refresh()
  }
  createEffect(on(scope, () => {
    revision++
    setPages([undefined])
    setState({ snapshot: undefined, receipt: undefined, busy: false, failed: false, unconfirmed: false })
    void refresh()
  }))
  onCleanup(() => { revision++ })
  return <section data-testid="activity-move-section" aria-label={props.language.t("orchestra.monitor.moveTitle")}>
    <h2>{props.language.t("orchestra.monitor.moveTitle")}</h2>
    <p class="mx-note">{props.language.t("orchestra.monitor.moveDescription")}</p>
    <Show when={supported() && scope()} fallback={<p role="status">{props.language.t("orchestra.monitor.moveUnavailable")}</p>}>
      <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh()}>{props.language.t("orchestra.monitor.moveRefresh")}</button>
      <Show when={pages().length > 1}>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh(pages().slice(0, -1))}>{props.language.t("orchestra.monitor.movePrevious")}</button>
      </Show>
      <Show when={state.snapshot?.nextCursor}>{(cursor) =>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh([...pages(), cursor()])}>{props.language.t("orchestra.monitor.moveNext")}</button>
      }</Show>
      <Show when={state.failed}><p class="activity-error" role="alert">{props.language.t("orchestra.monitor.moveFailed")}</p></Show>
      <Show when={state.unconfirmed}><p role="status">{props.language.t("orchestra.monitor.moveUnconfirmed")}</p></Show>
      <Show when={state.receipt}>{(receipt) => <p role="status">{props.language.t("orchestra.monitor.moveReceipt", { id: receipt().item.id, bytes: receipt().reclaimedBytes })}</p>}</Show>
      <Show when={state.snapshot} fallback={state.failed ? undefined
        : <p role="status">{props.language.t(state.busy ? "orchestra.monitor.moveLoading" : "orchestra.monitor.moveUnavailable")}</p>}>
        <Show when={items().length} fallback={<p>{props.language.t("orchestra.monitor.moveEmpty")}</p>}>
          <table class="mx-table"><thead><tr><th>{props.language.t("orchestra.monitor.id")}</th><th>{props.language.t("orchestra.monitor.state")}</th><th>{props.language.t("orchestra.monitor.moveAction")}</th></tr></thead>
            <tbody><For each={items()}>{(item) => <tr data-testid="activity-move-row">
              <td><span>{item.registrationID} · {item.bytes} bytes</span><br /><code title={item.hash}>{item.hash.slice(0, 16)}</code></td><td>{item.state}</td><td>
                <Show when={item.state === "Original" || item.state === "Restored"}><button type="button" class="mx-btn" data-testid="activity-move" disabled={state.busy || state.failed} onClick={() => void act(item, "move")}>{props.language.t("orchestra.monitor.moveAction")}</button></Show>
                <Show when={item.state === "Moved"}><button type="button" class="mx-btn" data-testid="activity-move-restore" disabled={state.busy || state.failed} onClick={() => void act(item, "restore")}>{props.language.t("orchestra.monitor.moveRestore")}</button></Show>
              </td></tr>}</For></tbody>
          </table>
        </Show>
      </Show>
    </Show>
  </section>
}
