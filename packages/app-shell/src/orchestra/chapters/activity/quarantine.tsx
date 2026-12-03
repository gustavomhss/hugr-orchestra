import type { ActivityEmpty } from "@orchestra/schema/activity-empty"
import type { ActivityRestore } from "@orchestra/schema/activity-restore"
import { createEffect, createMemo, on, onCleanup, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { nativeActivityURL } from "./native-scope"

export function ActivityQuarantine(props: { query: string }) {
  const language = useLanguage()
  const platform = usePlatform()
  const sdk = useServerSDK()
  const [state, setState] = createStore({
    scope: undefined as string | undefined,
    snapshot: undefined as ActivityEmpty.Snapshot | undefined,
    busy: false,
    failed: false,
    emptying: false,
    emptyUnconfirmed: false,
    receipt: undefined as ActivityEmpty.Receipt | undefined,
    restoreSnapshot: undefined as ActivityRestore.State | undefined,
    restoreBusy: false,
    restoreFailed: false,
    restoring: undefined as string | undefined,
    restoreFeedback: undefined as { key: string; outcome: ActivityRestore.Receipt["outcome"] } | undefined,
    unknownRestores: [] as string[],
  })
  let requestID = 0
  let restoreRequestID = 0
  let restoreActionID = 0
  let selectionID = 0
  let pending: AbortController | undefined
  const scope = () => nativeActivityURL(sdk().server)
  const supported = () => (platform.os === "windows" || (platform.platform === "desktop" && platform.os === "linux")) &&
    Boolean(platform.readActivityQuarantine && platform.emptyActivityQuarantine)
  const restoreSupported = () => platform.platform === "desktop" && platform.os === "linux" &&
    Boolean(platform.readActivityRestore && platform.restoreActivityQuarantine)
  const shown = createMemo(() => {
    const needle = props.query.trim().toLowerCase()
    const rows = state.snapshot?.rows ?? []
    return needle
      ? rows.filter((row) => `${row.label}\n${row.owner}\n${row.originalPath}\n${row.phase}`.toLowerCase().includes(needle))
      : rows
  })
  const shownRestore = createMemo(() => {
    const needle = props.query.trim().toLowerCase()
    const rows = state.restoreSnapshot?.rows ?? []
    return needle
      ? rows.filter((row) => `${row.source}\n${row.destination}\n${row.outcome}\n${row.targetID}`.toLowerCase().includes(needle))
      : rows
  })
  const filterMissRestore = () => Boolean(props.query.trim()) && shownRestore().length === 0

  const restoreKey = (request: ActivityRestore.Request) =>
    JSON.stringify([scope(), request.approvalID, request.targetID, request.generation])

  async function refreshRestore(request?: ActivityRestore.Request) {
    const serverURL = scope()
    const read = platform.readActivityRestore
    if (!serverURL || !read || !restoreSupported()) return
    const id = ++restoreRequestID
    setState({ scope: serverURL, restoreBusy: true, restoreFailed: false })
    try {
      const snapshot = await read(serverURL, request)
      if (restoreRequestID !== id || scope() !== serverURL) return
      if (!snapshot) {
        setState("restoreFailed", true)
        return
      }
      if (!request) setState("restoreSnapshot", snapshot)
      const current = state.restoreSnapshot
      if (request && current) {
        const key = restoreKey(request)
        const row = snapshot.rows.find((item) => restoreKey(item) === key)
        if (row) setState("restoreSnapshot", {
          ...current,
          rows: current.rows.map((item) => restoreKey(item) === key &&
            item.source === row.source && item.destination === row.destination ? row : item),
        })
      }
      return snapshot
    } catch {
      if (restoreRequestID === id && scope() === serverURL) setState("restoreFailed", true)
    } finally {
      if (restoreRequestID === id && scope() === serverURL) setState("restoreBusy", false)
    }
  }

  async function restore(row: ActivityRestore.Row) {
    const serverURL = scope()
    const perform = platform.restoreActivityQuarantine
    const request: ActivityRestore.Request = { approvalID: row.approvalID, targetID: row.targetID, generation: row.generation }
    const key = restoreKey(request)
    if (!serverURL || state.scope !== serverURL || !perform || !restoreSupported() || row.outcome !== "Out" ||
      state.restoreBusy || state.restoreFailed || state.restoring) return
    if (state.unknownRestores.includes(key)) return
    const id = ++restoreActionID
    const isCurrent = () => restoreActionID === id && scope() === serverURL
    const recordFeedback = (outcome: ActivityRestore.Receipt["outcome"]) => {
      setState("restoreFeedback", { key, outcome })
      if (outcome === "Unknown") setState("unknownRestores", (keys) => keys.includes(key) ? keys : [...keys, key])
    }
    setState({ restoring: key, restoreFeedback: undefined })
    try {
      const receipt = await perform(serverURL, request).catch(() => "unconfirmed" as const)
      if (!isCurrent()) return
      if (!receipt) return
      const persisted = await refreshRestore(request)
      if (!isCurrent()) return
      const recorded = persisted?.rows.find((item) => restoreKey(item) === key &&
        item.source === row.source && item.destination === row.destination)
      if (recorded?.outcome === "Restored") return recordFeedback("Restored")
      if (recorded?.outcome === "Out" && receipt !== "unconfirmed" && restoreKey(receipt) === key &&
        receipt.outcome === "Refused") return recordFeedback("Refused")
      recordFeedback("Unknown")
    } catch {
      if (isCurrent()) recordFeedback("Unknown")
    } finally {
      if (isCurrent()) setState("restoring", undefined)
    }
  }

  async function refresh() {
    const serverURL = scope()
    const read = platform.readActivityQuarantine
    if (!serverURL || !read || !supported()) return undefined
    pending?.abort()
    const request = new AbortController()
    pending = request
    const id = ++requestID
    setState({ scope: serverURL, busy: true, failed: false })
    try {
      const snapshot = await read(serverURL)
      if (request.signal.aborted || requestID !== id || scope() !== serverURL) return undefined
      if (!snapshot) setState("failed", true)
      else setState({ snapshot, receipt: undefined })
      return snapshot
    } catch {
      if (!request.signal.aborted && requestID === id && scope() === serverURL) setState("failed", true)
      return undefined
    } finally {
      if (pending === request) {
        pending = undefined
        if (requestID === id && scope() === serverURL) setState("busy", false)
      }
    }
  }

  async function empty() {
    const serverURL = scope()
    const emptyQuarantine = platform.emptyActivityQuarantine
    const snapshot = state.snapshot
    if (!serverURL || state.scope !== serverURL || !emptyQuarantine || !supported() || !snapshot?.canEmpty ||
      snapshot.rows.length === 0 || state.emptying || state.busy || state.failed) return
    const selection = selectionID
    const current = () => scope() === serverURL && selectionID === selection
    const bindings = snapshot.rows.map(({ targetID, generation }) => ({ targetID, generation }))
    setState({ emptying: true, emptyUnconfirmed: false, receipt: undefined })
    try {
      const receipt = await emptyQuarantine(serverURL)
      if (!current()) return
      if (!receipt) setState("emptyUnconfirmed", true)
      if (platform.os === "linux") {
        const authoritative = await refresh()
        if (!current()) return
        const exactReceipt = receipt && receipt.targets.length === bindings.length && receipt.targets.every((target, index) =>
          target.targetID === bindings[index]?.targetID && target.generation === bindings[index]?.generation)
        const batchAbsent = authoritative && !authoritative.partial && bindings.every((binding) =>
          !authoritative.rows.some((row) => row.targetID === binding.targetID && row.generation === binding.generation))
        const batchStillPresent = authoritative && !authoritative.partial && bindings.every((binding) =>
          authoritative.rows.some((row) => row.targetID === binding.targetID && row.generation === binding.generation))
        if (receipt?.outcome === "Verified" && exactReceipt && batchAbsent) setState("receipt", receipt)
        else if (receipt?.outcome === "Refused" && exactReceipt && batchStillPresent) setState("receipt", receipt)
        else setState("emptyUnconfirmed", true)
      } else {
        if (receipt) setState("receipt", receipt)
        await refresh()
        if (current() && receipt) setState("receipt", receipt)
      }
    } catch {
      if (current()) setState("emptyUnconfirmed", true)
    } finally {
      if (current()) setState("emptying", false)
    }
  }

  createEffect(on(scope, (serverURL) => {
    selectionID++
    requestID++
    restoreRequestID++
    restoreActionID++
    pending?.abort()
    pending = undefined
    setState({ scope: serverURL, snapshot: undefined, busy: Boolean(serverURL && supported()), failed: false,
      emptying: false, emptyUnconfirmed: false, receipt: undefined, restoreSnapshot: undefined,
      restoreBusy: Boolean(serverURL && restoreSupported()), restoreFailed: false, restoring: undefined,
      restoreFeedback: undefined })
    if (serverURL && supported()) void refresh()
    if (serverURL && restoreSupported()) void refreshRestore()
  }, { defer: false }))
  onCleanup(() => {
    selectionID++
    requestID++
    restoreRequestID++
    restoreActionID++
    pending?.abort()
  })

  const filterMiss = () => Boolean(props.query.trim()) && shown().length === 0

  return (
    <section aria-busy={state.busy || state.emptying || state.restoreBusy || Boolean(state.restoring)}>
      <Show when={restoreSupported()}>
        <div class="activity-section-heading">
          <p class="mx-note">{language.t("orchestra.monitor.restoreSource")}</p>
          <button type="button" class="mx-btn" disabled={state.restoreBusy || Boolean(state.restoring) || !scope()} onClick={() => void refreshRestore()}>
            {language.t("orchestra.monitor.refresh")}
          </button>
        </div>
        <Show when={!scope()}>
          <div class="mx-empty" role="status"><strong>{language.t("orchestra.monitor.quarantineSidecarUnavailable")}</strong></div>
        </Show>
        <Show when={state.restoreFailed}>
          <p class="activity-error" role="alert">{language.t("orchestra.monitor.restoreReadFailed")}</p>
        </Show>
        <Show when={state.restoreFeedback}>
          {(feedback) => <p class="mx-note" role="status">{language.t(`orchestra.monitor.restoreReceipt.${feedback().outcome}`)}</p>}
        </Show>
        <Show when={state.restoreSnapshot} fallback={scope() && !state.restoreFailed
          ? <div class="mx-empty" role="status"><strong>{language.t(state.restoreBusy ? "orchestra.monitor.quarantineLoading" : "orchestra.monitor.quarantineUnread")}</strong></div>
          : undefined}>
          {(snapshot) => <>
            <p class="mx-note" role="status">
              {language.t("orchestra.monitor.restoreCount", { count: snapshot().rows.length })}
              {snapshot().partial ? ` · ${language.t("orchestra.monitor.quarantinePartial")}` : ""}
            </p>
            <Show when={snapshot().rows.length === 0}>
              <div class="mx-empty" role="status"><strong>{language.t("orchestra.monitor.restoreEmpty")}</strong></div>
            </Show>
            <Show when={snapshot().rows.length > 0 && shownRestore().length === 0}>
              <div class="mx-empty" role="status"><strong>{language.t(filterMissRestore() ? "orchestra.monitor.filterMiss" : "orchestra.monitor.restoreEmpty")}</strong></div>
            </Show>
            <Show when={shownRestore().length > 0}>
              <div class="activity-table-scroll">
                <table class="activity-table">
                  <thead><tr>
                    <th scope="col">{language.t("orchestra.monitor.restoreObject")}</th>
                    <th scope="col">{language.t("orchestra.monitor.restoreSourcePath")}</th>
                    <th scope="col">{language.t("orchestra.monitor.restoreCustodyPath")}</th>
                    <th scope="col">{language.t("orchestra.monitor.state")}</th>
                    <th scope="col">{language.t("orchestra.monitor.action")}</th>
                  </tr></thead>
                  <tbody><For each={shownRestore()}>{(row) => {
                    const key = restoreKey(row)
                    return <tr>
                      <td>{row.targetID}</td>
                      <td class="activity-path"><code>{row.source}</code></td>
                      <td class="activity-path"><code>{row.destination}</code></td>
                      <td>{language.t(`orchestra.monitor.restoreState.${row.outcome}`)}</td>
                      <td><Show when={row.outcome === "Out"}>
                        <button type="button" class="mx-btn" disabled={state.restoreBusy || state.restoreFailed || Boolean(state.restoring) || state.unknownRestores.includes(key)} onClick={() => void restore(row)}>
                          {language.t(state.restoring === key ? "orchestra.monitor.restoring" : "orchestra.monitor.restoreAction")}
                        </button>
                      </Show></td>
                    </tr>
                  }}</For></tbody>
                </table>
              </div>
            </Show>
          </>}
        </Show>
      </Show>
      <Show when={supported()} fallback={
        <div class="mx-empty" role="status"><strong>{language.t("orchestra.monitor.quarantineUnsupported")}</strong></div>
      }>
      <>
      <div class="activity-section-heading">
        <p class="mx-note">{language.t("orchestra.monitor.quarantineSource")}</p>
        <Show when={supported()}>
          <div>
            <button type="button" class="mx-btn" disabled={state.busy || !supported() || !scope()} onClick={() => void refresh()}>
              {language.t("orchestra.monitor.refresh")}
            </button>
            <button type="button" class="mx-btn" disabled={!state.snapshot?.canEmpty || state.snapshot.rows.length === 0 ||
              state.scope !== scope() || state.busy || state.failed || state.emptying || !supported()} onClick={() => void empty()}>
              {language.t(state.emptying ? "orchestra.monitor.quarantineEmptying" : "orchestra.monitor.quarantineEmptyAction")}
            </button>
          </div>
        </Show>
      </div>
      <Show when={supported() && !scope()}>
        <div class="mx-empty" role="status"><strong>{language.t("orchestra.monitor.quarantineSidecarUnavailable")}</strong></div>
      </Show>
      <Show when={state.failed}>
        <p class="activity-error" role="alert">{language.t(platform.os === "linux"
          ? "orchestra.monitor.quarantineLinuxReadFailed"
          : "orchestra.monitor.quarantineReadFailed")}</p>
      </Show>
      <Show when={state.emptyUnconfirmed}>
        <p class="mx-note" role="status">{language.t("orchestra.monitor.quarantineEmptyUnconfirmed")}</p>
      </Show>
      <Show when={state.receipt}>
        {(receipt) => <div class="mx-note" role="status">
          <p>{language.t(`orchestra.monitor.quarantineReceipt.${receipt().outcome}`, { count: receipt().targets.length })}</p>
          <details>
            <summary>{language.t("orchestra.monitor.quarantineReceiptDetails")}</summary>
            <p>{language.t("orchestra.monitor.quarantineReceiptID", { id: receipt().previewID })}</p>
            <ul><For each={receipt().targets}>{(target) => <li>
              <code>{target.targetID}</code> · {language.t("orchestra.monitor.quarantineReceiptGeneration", { generation: target.generation })}
            </li>}</For></ul>
          </details>
        </div>}
      </Show>
      <Show when={state.snapshot} fallback={supported() && scope() && !state.failed
        ? <div class="mx-empty" role="status"><strong>{language.t(state.busy ? "orchestra.monitor.quarantineLoading" : "orchestra.monitor.quarantineUnread")}</strong></div>
        : undefined}>
        {(snapshot) => <>
          <p class="mx-note" role="status">
            {language.t("orchestra.monitor.quarantineCount", { count: snapshot().rows.length })}
            {snapshot().partial ? ` · ${language.t("orchestra.monitor.quarantinePartial")}` : ""}
          </p>
          <Show when={snapshot().rows.length === 0}>
            <div class="mx-empty" role="status"><strong>{language.t("orchestra.monitor.quarantineEmpty")}</strong></div>
          </Show>
          <Show when={snapshot().rows.length > 0 && shown().length === 0}>
            <div class="mx-empty" role="status"><strong>{language.t(filterMiss() ? "orchestra.monitor.filterMiss" : "orchestra.monitor.quarantineUnread")}</strong></div>
          </Show>
          <Show when={shown().length > 0}>
            <div class="activity-table-scroll">
              <table class="activity-table">
                <thead><tr>
                  <th scope="col">{language.t("orchestra.monitor.quarantineArtifact")}</th>
                  <th scope="col">{language.t("orchestra.monitor.owner")}</th>
                  <th scope="col">{language.t("orchestra.monitor.path")}</th>
                  <th scope="col">{language.t("orchestra.monitor.state")}</th>
                </tr></thead>
                <tbody><For each={shown()}>{(row) => <tr>
                  <td>{row.label}</td>
                  <td>{row.owner}</td>
                  <td class="activity-path"><code>{row.originalPath}</code></td>
                  <td>{language.t(`orchestra.monitor.quarantinePhase.${row.phase}`)}</td>
                </tr>}</For></tbody>
              </table>
            </div>
          </Show>
        </>}
      </Show>
      </>
      </Show>
    </section>
  )
}
