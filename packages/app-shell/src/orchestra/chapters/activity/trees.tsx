import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import type { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import { For, Show, createEffect, createMemo, on, onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { bytes } from "@/orchestra/actions/format"
import { nativeActivityURL } from "./native-scope"
import { readingAge } from "./reading"
import { applySnapshot } from "./snapshot"

const columns = ["process", "state", "owner", "members", "footprint"] as const
const technicalColumns = ["pid", "supervisorID", "memoryLimit", "age"] as const

export function ActivityTrees(props: { query: string; onReadCache?: () => void }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const platform = usePlatform()
  const [state, setState] = createStore({
    snapshot: undefined as ActivityMonitor.Snapshot | undefined,
    busy: false,
    failure: false,
    inspecting: undefined as string | undefined,
    inspected: undefined as string | undefined,
    inspectionErrors: new Map<string, number | undefined>(),
    includeHistory: false,
    stopping: false,
    technical: false,
    queryAvailability: undefined as { scope: string; available: boolean } | undefined,
    queryResult: undefined as "submitted" | "refused" | "outcome-unknown" | "unavailable" | undefined,
    stopResult: undefined as { scope: string; uncertain: boolean } | undefined,
    receivedAt: performance.now(),
    now: performance.now(),
    freeze: undefined as {
      scope: string
      recordID: string
      owner: string
      memberPID: number
      state?: ActivityFreeze.State
      result?: ActivityFreeze.Receipt["phase"]
    } | undefined,
  })
  const controller = new AbortController()
  let request: AbortController | undefined
  let freezeRead = 0
  let availabilityRead = 0
  let firstSnapshot = true
  let cpuFollowup: ReturnType<typeof setTimeout> | undefined
  createEffect(on(sdk, () => {
    request?.abort()
    request = undefined
    clearTimeout(cpuFollowup)
    firstSnapshot = true
    setState({ snapshot: undefined, busy: false, failure: false, inspecting: undefined,
      inspected: undefined, inspectionErrors: new Map(), freeze: undefined, stopResult: undefined, queryResult: undefined })
    void refresh()
  }, { defer: true }))
  const age = (sampledAt: number | undefined) => {
    const value = readingAge({
      sampledAt,
      readAt: state.snapshot?.readAt ?? NaN,
      receivedAt: state.receivedAt,
      now: state.now,
    })
    return value === undefined
      ? language.t("orchestra.monitor.unread")
      : language.t("orchestra.monitor.seconds", { count: Math.floor(value / 1000) })
  }
  const historyCount = createMemo(() => state.snapshot?.records.filter((row) => row.state !== "alive").length ?? 0)
  const activeCount = createMemo(() => state.snapshot?.records.filter((row) => row.state === "alive").length ?? 0)
  const shown = createMemo(() => {
    const needle = props.query.trim().toLowerCase()
    return (
      state.snapshot?.records.filter((row) => {
        if (row.recordID === state.inspected) return true
        if (!state.includeHistory && row.state !== "alive") return false
        return [row.executable, row.owner, String(row.pid), ...(row.members?.map((member) => member.name ?? "") ?? [])]
          .some((value) => value.toLowerCase().includes(needle))
      }).sort((left, right) => Number(right.state === "alive") - Number(left.state === "alive") || right.startedAt - left.startedAt) ?? []
    )
  })
  const stateKeys = {
    alive: "orchestra.monitor.state.alive",
    gone: "orchestra.monitor.state.gone",
    unknown: "orchestra.monitor.state.unknown",
  } as const

  const stopScope = () => nativeActivityURL(sdk().server)
  const queryAvailable = () => {
    const scope = stopScope()
    return Boolean(scope && platform.stopActivityQuery && (!platform.isActivityStopQueryAvailable ||
      (state.queryAvailability?.scope === scope && state.queryAvailability.available)))
  }
  async function refreshQueryAvailability() {
    const scope = stopScope()
    const read = platform.isActivityStopQueryAvailable
    const attempt = ++availabilityRead
    if (!scope || !read || !platform.stopActivityQuery) return
    const available = await read(scope).catch(() => false)
    if (!controller.signal.aborted && attempt === availabilityRead && stopScope() === scope)
      setState("queryAvailability", { scope, available })
  }
  createEffect(on(stopScope, (scope) => {
    setState("queryAvailability", undefined)
    if (scope) void refreshQueryAvailability()
    if (state.freeze && state.freeze.scope !== scope) setState("freeze", undefined)
  }))

  async function stop(recordID: string) {
    const scope = stopScope()
    const request = platform.stopActivityTree
    if (!scope || !request || state.stopping || state.busy) return
    const client = sdk()
    setState({ stopping: true, stopResult: undefined })
    try {
      const receipt = await request(scope, { recordID }).catch(() => undefined)
      if (receipt && !controller.signal.aborted && stopScope() === scope && sdk() === client) {
        setState("stopResult", { scope, uncertain: receipt.outcomes.some((outcome) => outcome.state === "unknown") })
        await refresh(recordID)
      }
    } finally {
      if (!controller.signal.aborted) setState("stopping", false)
    }
  }

  createEffect(() => {
    props.query
    setState({ queryResult: undefined, inspected: undefined })
  })

  async function stopQuery() {
    const scope = stopScope()
    const request = platform.stopActivityQuery
    const query = props.query.trim()
    if (!scope || !request || !queryAvailable() || !query || /^\d+$/.test(query) || state.stopping || state.busy) return
    const client = sdk()
    setState({ stopping: true, queryResult: undefined })
    try {
      const result = await request(scope, query).catch(() => undefined)
      if (!controller.signal.aborted && stopScope() === scope && sdk() === client && props.query.trim() === query) {
        setState("queryResult", result ?? "unavailable")
        if (result === "submitted" || result === "outcome-unknown") await refresh()
      }
    } finally {
      if (!controller.signal.aborted) setState("stopping", false)
    }
  }

  function failedInspection(row: ActivityMonitor.Record) {
    return state.inspectionErrors.has(row.recordID)
  }

  function memberAvailable(row: ActivityMonitor.Record) {
    return row.supervisorID && row.members?.length === 1 && row.state === "alive" &&
      !row.inspectionFailed && !failedInspection(row)
  }

  function memberControl(row: ActivityMonitor.Record) {
    const control = state.freeze
    if (control?.scope !== stopScope() || control?.recordID !== row.recordID || control.owner !== row.owner ||
      !memberAvailable(row) || row.members?.length !== 1 || row.members[0]?.pid !== control.memberPID ||
      control.state?.treeID !== row.supervisorID) return
    return control
  }

  async function readFreeze(recordID: string, result?: ActivityFreeze.Receipt["phase"]) {
    const scope = stopScope()
    const read = platform.readActivityFreeze
    const selected = state.snapshot?.records.find((row) => row.recordID === recordID)
    if (!scope || !read || !selected || !memberAvailable(selected) || selected.members?.length !== 1) return
    const client = sdk()
    const attempt = ++freezeRead
    setState("freeze", { scope, recordID, owner: selected.owner, memberPID: selected.members![0]!.pid, state: undefined, result })
    const value = await read(scope, { recordID }).catch(() => undefined)
    if (attempt !== freezeRead || sdk() !== client || stopScope() !== scope || controller.signal.aborted) return
    if (value?.recordID === recordID && value.treeID === selected.supervisorID && value.member.startsWith(`${selected.members![0]!.pid}:`)) {
      setState("freeze", { scope, recordID, owner: selected.owner, memberPID: selected.members![0]!.pid, state: value, result })
      return
    }
    setState("freeze", undefined)
  }

  async function freeze(recordID: string, action: ActivityFreeze.Action) {
    const scope = stopScope()
    const request = platform.freezeActivityMember
    if (!scope || !request || state.busy || state.stopping || state.freeze?.scope !== scope ||
      state.freeze.state?.recordID !== recordID || state.freeze.state.next !== action) return
    const client = sdk()
    setState("stopping", true)
    try {
      const receipt = await request(scope, { recordID, action }).catch(() => undefined)
      if (!controller.signal.aborted && stopScope() === scope && sdk() === client) {
        await readFreeze(recordID, receipt?.phase ?? "unknown")
      }
    } finally {
      if (!controller.signal.aborted) setState("stopping", false)
    }
  }

  async function readMembers(recordID: string) {
    if (state.inspecting || state.stopping) return
    const client = sdk()
    if (await refresh(recordID) && sdk() === client && !controller.signal.aborted) await readFreeze(recordID)
  }

  async function refresh(recordID?: string) {
    const client = sdk()
    if (controller.signal.aborted || (request && (!recordID || state.inspecting))) return false
    // A passive read must never swallow a click or overwrite the resulting member sample.
    request?.abort()
    const read = new AbortController()
    request = read
    const stale = () => read.signal.aborted || sdk() !== client
    const previous = state.snapshot?.records.find((row) => row.recordID === recordID)?.sampledAt
    setState({ busy: true, inspecting: recordID })
    if (recordID) {
      freezeRead++
      setState({ inspected: recordID, freeze: undefined })
    }
    try {
      await client.ready
      if (stale()) return false
      const snapshot = recordID
        ? await client.orchestra.activity.inspect({ recordID }, { signal: read.signal })
        : await client.orchestra.activity.snapshot({ signal: read.signal })
      if (stale()) return false
      const receivedAt = performance.now()
      if (state.snapshot && state.snapshot.instanceID !== snapshot.instanceID) {
        setState({ inspected: undefined, inspectionErrors: new Map(), freeze: undefined })
      } else if (state.inspectionErrors.size) {
        setState("inspectionErrors", new Map<string, number | undefined>(snapshot.records
          .filter((row) => failedInspection(row) &&
            (row.inspectionFailed || row.sampledAt === state.inspectionErrors.get(row.recordID)))
          .map((row) => [row.recordID, state.inspectionErrors.get(row.recordID)])))
      }
      setState(applySnapshot(snapshot))
      setState({ failure: false, receivedAt, now: receivedAt })
      if (recordID) {
        const row = snapshot.records.find((row) => row.recordID === recordID)
        if (row?.sampledAt !== undefined && row.sampledAt !== previous && !row.inspectionFailed) return true
        setState("inspectionErrors", new Map(state.inspectionErrors).set(recordID, previous))
        return false
      }
      if (firstSnapshot) {
        firstSnapshot = false
        if (!snapshot.cpu && !document.hidden) {
          // The server needs at least 250 ms between cumulative CPU samples.
          cpuFollowup = setTimeout(() => {
            if (!document.hidden && !stale() && !state.snapshot?.cpu) void refresh()
          }, 350)
        }
      }
      return true
    } catch {
      if (!stale()) {
        if (recordID) setState("inspectionErrors", new Map(state.inspectionErrors).set(recordID, previous))
        if (!recordID) setState("failure", true)
      }
      return false
    } finally {
      if (request === read) {
        request = undefined
        setState({ busy: false, inspecting: undefined })
      }
    }
  }

  onMount(() => {
    void refresh()
    const poll = setInterval(() => {
      if (!document.hidden) {
        void refresh()
        void refreshQueryAvailability()
      }
    }, 2000)
    const tick = setInterval(() => setState("now", performance.now()), 1000)
    onCleanup(() => {
      clearInterval(poll)
      clearInterval(tick)
    })
  })
  onCleanup(() => {
    clearTimeout(cpuFollowup)
    request?.abort()
    request = undefined
    controller.abort()
  })

  return (
    <div aria-busy={state.busy}>
      <div class="activity-section-heading">
        <div class="activity-view-options">
          <label class="activity-history">
            <input type="checkbox" checked={state.includeHistory}
              onChange={(event) => setState({ includeHistory: event.currentTarget.checked, inspected: undefined })} />
            {language.t("orchestra.monitor.includeHistory")} ({historyCount()})
          </label>
          <label class="activity-technical">
            <input type="checkbox" checked={state.technical} onChange={(event) => setState("technical", event.currentTarget.checked)} />
            {language.t("orchestra.monitor.technicalColumns")}
          </label>
        </div>
        <Show when={queryAvailable()}>
          <button type="button" class="mx-btn" disabled={state.busy || state.stopping || !props.query.trim() || /^\d+$/.test(props.query.trim())} onClick={() => void stopQuery()}>
            {language.t("orchestra.monitor.stopQuery")}
          </button>
        </Show>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh()}>
          {language.t("orchestra.monitor.refresh")}
        </button>
      </div>
      <Show when={platform.platform === "desktop" && platform.os === "linux" && stopScope() && !queryAvailable()}>
        <p class="mx-note" role="status">{language.t("orchestra.monitor.stopQueryUnsupported")}</p>
      </Show>
      <Show when={state.queryResult}>
        {(result) => <p role="status">{language.t(result() === "submitted" ? "orchestra.monitor.stopQuerySubmitted" : result() === "outcome-unknown" ? "orchestra.monitor.stopQueryUnknown" : "orchestra.monitor.stopQueryUnavailable")}</p>}
      </Show>
      <Show when={state.failure}>
        <p class="activity-error" role="alert">
          {language.t("orchestra.monitor.processFailed")}
        </p>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh()}>
          {language.t("orchestra.monitor.retryTrees")}
        </button>
      </Show>
      <Show when={state.stopResult?.scope === stopScope() && state.stopResult}>
        {(result) => <p role="status">{language.t(result().uncertain ? "orchestra.monitor.stopUncertain" : "orchestra.monitor.stopConfirmed")}</p>}
      </Show>
      <section class="activity-tree-overview" aria-label={language.t("orchestra.monitor.treeOverviewTitle")}>
        <div>
          <span>{language.t("orchestra.monitor.treeOverviewTitle")}</span>
          <Show when={state.snapshot} fallback={<strong>{language.t(state.busy
            ? "orchestra.monitor.loadingTrees"
            : state.failure ? "orchestra.monitor.processFailed" : "orchestra.monitor.unread")}</strong>}>
            <strong>{language.t("orchestra.monitor.treeCount", { count: activeCount() })}</strong>
          </Show>
        </div>
        <div class="activity-cpu">
          <span>{language.t("orchestra.monitor.cpuLabel")}</span>
          <Show when={state.snapshot?.cpu} fallback={<strong>{language.t("orchestra.monitor.unread")}</strong>}>
            {(cpu) => (
              <>
                <strong>{language.t("orchestra.monitor.cpuPercent", { value: cpu().percent.toFixed(1) })}</strong>
                <Show when={state.technical}>
                  <span class="mx-note">{cpu().source}</span>
                  <span class="mx-note">
                    {language.t("orchestra.monitor.cpuWindow", {
                      seconds: (cpu().windowMs / 1000).toFixed(1),
                      age: age(cpu().sampledAt),
                    })}
                  </span>
                </Show>
              </>
            )}
          </Show>
        </div>
      </section>
      <details class="activity-coverage">
        <summary>{language.t("orchestra.monitor.coverageTitle")}</summary>
        <p>{language.t("orchestra.monitor.processSource")}</p>
        <p>{language.t("orchestra.monitor.processCoverage")}</p>
        <p>{language.t("orchestra.monitor.inspectionHint")}</p>
        <p>{language.t("orchestra.monitor.rssAccounting")}</p>
        <p>{language.t("orchestra.monitor.pressureUnread")}</p>
        <Show when={(state.snapshot?.retired ?? 0) > 0}>
          <p>{language.t("orchestra.monitor.retired", { count: state.snapshot?.retired ?? 0 })}</p>
        </Show>
      </details>
      <Show
        when={state.snapshot}
        fallback={state.busy ? (
          <div class="mx-empty" role="status">
            <strong>{language.t("orchestra.monitor.loadingTrees")}</strong>
          </div>
        ) : state.failure ? (
          <div class="mx-empty" role="status">
            <strong>{language.t("orchestra.monitor.processFailed")}</strong>
          </div>
        ) : (
          <div class="mx-empty" role="status">
            <strong>{language.t("orchestra.monitor.noObserved")}</strong>
            <Show when={!props.query.trim() && props.onReadCache}>
              <button type="button" class="mx-btn" onClick={props.onReadCache}>
                {language.t("orchestra.monitor.measureCache")}
              </button>
            </Show>
          </div>
        )}
      >
        <Show when={state.technical}>
          <p class="mx-note">{language.t("orchestra.monitor.processCount", { count: state.snapshot?.records.length ?? 0 })}</p>
        </Show>
        <Show
          when={shown().length > 0}
          fallback={
            <div class="mx-empty" role="status">
              <strong>
                {language.t(props.query.trim()
                  ? "orchestra.monitor.filterMiss"
                  : historyCount() > 0 ? "orchestra.monitor.noActiveTrees" : "orchestra.monitor.noObserved")}
              </strong>
              <Show when={!props.query.trim()}>
                <>
                  <Show when={historyCount() > 0 && !state.includeHistory}>
                    <button type="button" class="mx-btn" onClick={() => setState("includeHistory", true)}>
                      {language.t("orchestra.monitor.showRecentTrees")}
                    </button>
                  </Show>
                  <Show when={!state.failure && props.onReadCache}>
                    <button type="button" class="mx-btn" onClick={props.onReadCache}>
                      {language.t("orchestra.monitor.measureCache")}
                    </button>
                  </Show>
                </>
              </Show>
            </div>
          }
        >
          <div class="activity-table-scroll">
            <table class="activity-table activity-tree-table">
              <thead>
                <tr>
                  <For each={columns}>
                    {(column) => <th scope="col">{language.t(`orchestra.monitor.${column}`)}</th>}
                  </For>
                  <Show when={state.technical}>
                    <For each={technicalColumns}>
                      {(column) => <th scope="col">{language.t(`orchestra.monitor.${column}`)}</th>}
                    </For>
                  </Show>
                </tr>
              </thead>
              <tbody>
                <For each={shown()}>
                  {(row) => (
                    <tr>
                      <td>
                        <details>
                          <summary class="activity-process">
                            <span>{row.executable}</span><small>PID {row.pid}</small>
                          </summary>
                          <Show when={platform.stopActivityTree && stopScope() && row.supervisorID && row.members?.length &&
                            row.state === "alive" && !row.inspectionFailed && !failedInspection(row) &&
                            (platform.os !== "linux" || memberControl(row)?.state?.next === "suspend")}>
                            <button type="button" class="mx-btn" disabled={state.busy || state.stopping} onClick={() => void stop(row.recordID)}>
                              {language.t("orchestra.monitor.stopMembers")}
                            </button>
                          </Show>
                          <Show when={memberControl(row)?.state}>
                            {(freezeState) => (
                              <Show when={freezeState().next === "suspend" || freezeState().next === "resume"}
                                fallback={<p role="status">{language.t("orchestra.monitor.memberControlBlocked")}</p>}>
                                <button type="button" class="mx-btn" disabled={state.busy || state.stopping}
                                  onClick={() => {
                                    const next = freezeState().next
                                    if (next !== "blocked") void freeze(row.recordID, next)
                                  }}>
                                  {language.t(freezeState().next === "resume" ? "orchestra.monitor.resumeMember" : "orchestra.monitor.suspendMember")}
                                </button>
                              </Show>
                            )}
                          </Show>
                          <Show when={memberControl(row)?.result}>
                            {(result) => <p role="status">{language.t(result() === "resumed"
                              ? "orchestra.monitor.memberResumed"
                              : result() === "suspended" ? "orchestra.monitor.memberSuspended" : "orchestra.monitor.memberUnconfirmed")}</p>}
                          </Show>
                          <Show when={state.technical}>
                            <p class="mx-note">
                              {language.t(
                                row.footprint?.hypothesis === "compatible-with-logical-leak"
                                  ? "orchestra.monitor.hypothesisCompatible"
                                  : "orchestra.monitor.hypothesisInsufficient",
                              )}
                            </p>
                            <p class="mx-note">{language.t("orchestra.monitor.reachabilityUnread")}</p>
                            <Show when={row.source}>
                              <p class="mx-note">{row.source}</p>
                            </Show>
                          </Show>
                          <Show when={failedInspection(row)}>
                            <p class="activity-error" role="alert">{language.t("orchestra.monitor.memberReadUnavailable")}</p>
                          </Show>
                          <Show when={row.members?.length === 0 && !row.inspectionFailed}>
                            <p class="mx-note">{language.t("orchestra.monitor.noMembersObserved")}</p>
                          </Show>
                          <Show when={row.members?.length && (row.state === "unknown" || row.inspectionFailed || failedInspection(row))}>
                            <p class="mx-note">{language.t("orchestra.monitor.previousMembers")}</p>
                          </Show>
                          <ul class="activity-members">
                            <For each={row.members}>
                              {(member) => (
                                <li>
                                  <code>{member.pid}</code> {member.name ?? language.t("orchestra.monitor.unread")}
                                </li>
                              )}
                            </For>
                          </ul>
                        </details>
                      </td>
                      <td>{language.t(stateKeys[row.state])}</td>
                      <td>{row.owner || language.t("orchestra.monitor.ownerNotRecorded")}</td>
                      <td>
                        <div class="activity-member-reading">
                          <Show when={row.members !== undefined && row.state !== "unknown" && !row.inspectionFailed && !failedInspection(row)}>
                            <span>{row.members?.length}</span>
                          </Show>
                          <Show when={row.supervisorID && row.state !== "gone"} fallback={row.members === undefined ? "—" : undefined}>
                            <button
                              type="button"
                              class="mx-btn"
                              disabled={Boolean(state.inspecting) || state.stopping}
                              onClick={(event) => {
                                const details = event.currentTarget.closest("tr")?.querySelector("details")
                                if (details) details.open = true
                                void readMembers(row.recordID)
                              }}
                            >
                              {language.t(state.inspecting === row.recordID
                                ? "orchestra.monitor.readingMembers" : "orchestra.monitor.inspect")}
                            </button>
                          </Show>
                        </div>
                      </td>
                      <td class="activity-footprint">
                        <Show when={row.footprint} fallback={language.t(
                          row.supervisorID && row.members === undefined && !row.inspectionFailed
                            ? "orchestra.monitor.footprintBeforeReading"
                            : "orchestra.monitor.footprintMissing",
                        )}>
                          {(footprint) => (
                            <>
                              <span>{bytes(footprint().bytes)}</span>
                              <Show when={failedInspection(row) || row.state !== "alive" || footprint().sampledAt !== row.sampledAt}>
                                <span class="mx-note">{language.t("orchestra.monitor.previousReading")}</span>
                              </Show>
                              <Show when={state.technical}>
                                <span class="mx-note">{footprint().source} · {language.t("orchestra.monitor.footprintAge", { age: age(footprint().sampledAt) })}</span>
                              </Show>
                            </>
                          )}
                        </Show>
                      </td>
                      <Show when={state.technical}>
                        <td><code>{row.pid}</code></td>
                        <td><code>{row.supervisorID ?? language.t("orchestra.monitor.unread")}</code></td>
                        <td>
                          <Show when={row.memoryLimit} fallback={language.t("orchestra.monitor.unread")}>
                            {(limit) => (
                              <div role="status" aria-label={language.t("orchestra.monitor.memoryLimitLabel")}>
                                <div>{language.t("orchestra.monitor.memoryLimitValue", {
                                  rss: limit().rssBytes, limit: limit().limitBytes,
                                })}</div>
                                <div class="mx-note">
                                  {language.t("orchestra.monitor.memoryLimitSampledAt", { timestamp: limit().sampledAt })}
                                </div>
                                <div class="mx-note">{language.t("orchestra.monitor.memoryLimitSource")}</div>
                              </div>
                            )}
                          </Show>
                        </td>
                        <td>{age(row.sampledAt)}</td>
                      </Show>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>

    </div>
  )
}
