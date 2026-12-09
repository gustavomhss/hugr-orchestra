import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { type ServerSDK, useServerSDK } from "@/context/server-sdk"
import { sampleAnchor } from "./reading"

const columns = ["path", "logical", "state", "age"] as const

export function ActivityDisk(props: { rootID: ActivityMonitor.DiskRootID; query: string; measureFor?: ServerSDK }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const [state, setState] = createStore({
    snapshot: undefined as ActivityMonitor.DiskSnapshot | undefined,
    busy: false,
    failed: false,
    logicalAnchor: undefined as number | undefined,
    attemptAnchor: undefined as number | undefined,
    now: performance.now(),
  })
  const [read, setRead] = createSignal<() => Promise<void>>()
  let measureFor = props.measureFor
  const root = createMemo(() => state.snapshot?.roots.find((row) => row.id === props.rootID))
  const matches = createMemo(() => root()?.path.toLowerCase().includes(props.query.trim().toLowerCase()))
  const age = (anchor: number | undefined) =>
    anchor === undefined
      ? language.t("orchestra.monitor.unread")
      : language.t("orchestra.monitor.seconds", { count: Math.floor((state.now - anchor) / 1000) })
  createEffect(on(sdk, (client) => {
    const controller = new AbortController()
    const stale = () => controller.signal.aborted || sdk() !== client
    setState({ snapshot: undefined, busy: false, failed: false, logicalAnchor: undefined, attemptAnchor: undefined, now: performance.now() })
    async function refresh(measure: boolean) {
      if (state.busy || stale()) return
      setState("busy", true)
      await client
        .ready.then(() => {
          if (stale()) return
          return measure
            ? client.orchestra.activity.readDisk({ rootID: props.rootID }, { signal: controller.signal })
            : client.orchestra.activity.disk({ signal: controller.signal })
        })
        .then(
          (snapshot) => {
            if (stale() || !snapshot) return
            const now = Math.max(state.now, performance.now())
            const next = snapshot.roots.find((row) => row.id === props.rootID)
            const previous = root()
            const sameRoot = snapshot.instanceID === state.snapshot?.instanceID && next?.path === previous?.path
            const clock = { readAt: snapshot.readAt, receivedAt: now }
            setState({
              snapshot,
              logicalAnchor: sampleAnchor(
                next?.logical,
                previous?.logical,
                sameRoot ? state.logicalAnchor : undefined,
                clock,
              ),
              attemptAnchor: sampleAnchor(
                next?.attempt,
                previous?.attempt,
                sameRoot ? state.attemptAnchor : undefined,
                clock,
              ),
              now,
              failed: false,
            })
          },
          (error: unknown) => {
            if (stale()) return
            console.error("[activity] disk reading failed", error)
            setState("failed", true)
          },
        )
      if (!stale()) setState("busy", false)
    }
    const initialRead = measureFor === client
    measureFor = undefined
    setRead(() => () => refresh(true))
    void refresh(initialRead)
    const tick = setInterval(() => setState("now", performance.now()), 1000)
    onCleanup(() => {
      controller.abort()
      clearInterval(tick)
    })
  }))

  return (
    <div aria-busy={state.busy}>
      <div class="activity-section-heading">
        <details class="activity-coverage">
          <summary>{language.t("orchestra.monitor.diskCoverage")}</summary>
          <p>{language.t("orchestra.monitor.diskSource")}</p>
          <p>{language.t("orchestra.monitor.diskLimit")}</p>
        </details>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void read()?.()}>
          {language.t("orchestra.monitor.measureDisk")}
        </button>
      </div>
      <Show when={state.failed}>
        <p class="activity-error" role="alert">
          {language.t("orchestra.monitor.diskFailed")}
        </p>
      </Show>
      <Show when={root()} fallback={
        <Show when={!state.failed}>
          <p role="status">{language.t(state.snapshot ? "orchestra.monitor.diskRootMissing" : "orchestra.monitor.diskLoading")}</p>
        </Show>
      }>
        {(row) => (
          <>
            <Show
              when={matches()}
              fallback={
                <div class="mx-empty" role="status">
                  {language.t("orchestra.monitor.filterMiss")}
                </div>
              }
            >
              <div class="activity-table-scroll" tabIndex={0} role="region" aria-label={language.t("orchestra.monitor.diskCoverage")}>
                <table class="activity-table">
                  <thead>
                    <tr>
                      <For each={columns}>
                        {(column) => <th scope="col">{language.t(`orchestra.monitor.${column}`)}</th>}
                      </For>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td class="activity-path">
                        <code dir="ltr" title={row().path}>{row().path}</code>
                      </td>
                      <td>
                        {row().logical
                          ? language.t("orchestra.monitor.bytes", { count: row().logical!.bytes })
                          : row().attempt ? language.t("orchestra.monitor.diskNoComplete") : "—"}
                      </td>
                      <td>
                        <Show when={row().attempt} keyed fallback={language.t("orchestra.monitor.diskNotMeasured")}>
                          {(attempt) => attempt.state === "complete"
                            ? language.t("orchestra.monitor.walkComplete")
                            : language.t("orchestra.monitor.walkPartialObserved", {
                              bytes: attempt.observedBytes,
                              entries: attempt.entries,
                            })}
                        </Show>
                      </td>
                      <td>{row().logical ? age(state.logicalAnchor) : "—"}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Show when={row().attempt}>
                {(attempt) => (
                  <details class="activity-coverage activity-disk-details">
                    <summary>
                      {attempt().state === "complete"
                        ? language.t("orchestra.monitor.walkDetails", {
                          bytes: attempt().observedBytes,
                          entries: attempt().entries,
                          age: age(state.attemptAnchor),
                          issues: attempt().issueCount,
                        })
                        : language.t("orchestra.monitor.walkPartialDetails", {
                          age: age(state.attemptAnchor),
                          issues: attempt().issueCount,
                        })}
                    </summary>
                    <Show when={attempt().issueCount > 0}>
                      <p>{language.t("orchestra.monitor.gapsLimit")}</p>
                      <ul>
                        <For each={attempt().issues}>
                          {(issue) => (
                            <li>
                              <code dir="ltr">{issue.path}</code><span>{language.t(`orchestra.monitor.diskIssue.${issue.reason}`)}</span>
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                  </details>
                )}
              </Show>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}
