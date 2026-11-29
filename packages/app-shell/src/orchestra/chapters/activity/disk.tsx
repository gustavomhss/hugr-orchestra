import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { For, Show, createMemo, onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { sampleAnchor } from "./reading"

const columns = ["path", "owner", "logical", "unique", "proof", "state", "age"] as const

export function ActivityDisk(props: { rootID: ActivityMonitor.DiskRootID; query: string; measureOnMount?: boolean }) {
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
  const controller = new AbortController()
  const root = createMemo(() => state.snapshot?.roots.find((row) => row.id === props.rootID))
  const matches = createMemo(() => root()?.path.toLowerCase().includes(props.query.trim().toLowerCase()))
  const age = (anchor: number | undefined) =>
    anchor === undefined
      ? language.t("orchestra.monitor.unread")
      : language.t("orchestra.monitor.seconds", { count: Math.floor((state.now - anchor) / 1000) })
  async function refresh(measure: boolean) {
    if (state.busy || controller.signal.aborted) return
    setState("busy", true)
    await sdk()
      .ready.then(() =>
        measure
          ? sdk().orchestra.activity.readDisk({ rootID: props.rootID }, { signal: controller.signal })
          : sdk().orchestra.activity.disk({ signal: controller.signal }),
      )
      .then(
        (snapshot) => {
          if (controller.signal.aborted) return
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
          if (controller.signal.aborted) return
          console.error("[activity] disk reading failed", error)
          setState("failed", true)
        },
      )
    if (!controller.signal.aborted) setState("busy", false)
  }
  onMount(() => {
    void refresh(props.measureOnMount === true)
    const tick = setInterval(() => setState("now", performance.now()), 1000)
    onCleanup(() => clearInterval(tick))
  })
  onCleanup(() => controller.abort())

  return (
    <div aria-busy={state.busy}>
      <div class="activity-section-heading">
        <p class="mx-note">{language.t("orchestra.monitor.diskSource")}</p>
        <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void refresh(true)}>
          {language.t("orchestra.monitor.measureDisk")}
        </button>
      </div>
      <Show when={state.failed}>
        <p class="activity-error" role="alert">
          {language.t("orchestra.monitor.diskFailed")}
        </p>
      </Show>
      <p class="mx-note">{language.t("orchestra.monitor.diskLimit")}</p>
      <Show when={root()} fallback={<p role="status">{language.t("orchestra.monitor.unread")}</p>}>
        {(row) => (
          <>
            <p class="mx-note" role="status">
              {language.t("orchestra.monitor.diskCount", { count: 1 })}
            </p>
            <Show
              when={matches()}
              fallback={
                <div class="mx-empty" role="status">
                  {language.t("orchestra.monitor.filterMiss")}
                </div>
              }
            >
              <div class="activity-table-scroll">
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
                        <code>{row().path}</code>
                      </td>
                      <td></td>
                      <td>
                        {row().logical
                          ? language.t("orchestra.monitor.bytes", { count: row().logical!.bytes })
                          : language.t("orchestra.monitor.unread")}
                      </td>
                      <td>{language.t("orchestra.monitor.notCollapsed")}</td>
                      <td>{language.t("orchestra.monitor.unproved")}</td>
                      <td>
                        <Show when={row().attempt} fallback={language.t("orchestra.monitor.unread")}>
                          {(attempt) => attempt().state === "complete"
                            ? language.t("orchestra.monitor.walkComplete")
                            : language.t("orchestra.monitor.walkPartialObserved", {
                              bytes: attempt().observedBytes,
                              entries: attempt().entries,
                            })}
                        </Show>
                      </td>
                      <td>{age(state.logicalAnchor)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Show when={row().attempt}>
                {(attempt) => (
                  <div class="mx-note">
                    <p>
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
                    </p>
                    <Show when={attempt().issueCount > 0}>
                      <p>{language.t("orchestra.monitor.gapsLimit")}</p>
                      <ul>
                        <For each={attempt().issues}>
                          {(issue) => (
                            <li>
                              <code>{issue.path}</code> · {language.t(`orchestra.monitor.diskIssue.${issue.reason}`)}
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                  </div>
                )}
              </Show>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}
