import { For, Show, createEffect, createMemo, on, onCleanup } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { createDockerReading } from "./docker-reading"

const columns = ["dockerContainer", "dockerSizeColumn"] as const

export function ActivityDocker(props: { query: string }) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const reading = createMemo(() => {
    const server = sdk()
    return createDockerReading({ api: server.orchestra.activity, ready: server.ready })
  })
  const state = () => reading().state
  const snapshot = () => state().snapshot
  const inventory = () => snapshot()?.inventory
  const unread = () => language.t("orchestra.monitor.unread")
  const shown = createMemo(() => {
    const query = props.query.trim().toLowerCase()
    return (inventory()?.containers ?? []).filter(
      (row) => row.containerID.toLowerCase().includes(query) || row.name?.toLowerCase().includes(query),
    )
  })

  function formatAge(anchor: number | undefined) {
    return anchor === undefined
      ? unread()
      : language.t("orchestra.monitor.seconds", { count: Math.floor((state().now - anchor) / 1000) })
  }
  const inventoryAge = createMemo(() => formatAge(state().inventoryAnchor))
  const attemptAge = createMemo(() => formatAge(state().attemptAnchor))
  const status = () => {
    if (state().read.busy) return "orchestra.monitor.dockerReading" as const
    if (!snapshot() && state().cache.busy) return "orchestra.monitor.dockerCacheLoading" as const
    if (inventory()?.sizeState === "pending") return "orchestra.monitor.dockerSizePending" as const
    if (inventory()?.sizeState === "unavailable") return "orchestra.monitor.dockerSizeUnavailable" as const
  }

  createEffect(
    on(reading, (current) => {
      void current.refresh()
      const timer = setInterval(() => current.tick(), 1000)
      onCleanup(() => {
        clearInterval(timer)
        current.dispose()
      })
    }),
  )

  return (
    <div>
      <div class="activity-section-heading activity-docker-heading">
        <Show when={inventory()}>
          <p class="mx-note">{language.t("orchestra.monitor.dockerAge", { age: inventoryAge() })}</p>
        </Show>
        <div class="activity-docker-actions">
          <button type="button" class="mx-btn" aria-busy={state().cache.busy} disabled={state().cache.busy} onClick={() => void reading().refresh()}>
            {language.t("orchestra.monitor.dockerCacheRefresh")}
          </button>
          <button
            type="button"
            class="mx-btn primary"
            aria-busy={state().read.busy}
            disabled={state().read.busy || state().awaitingCache || inventory()?.sizeState === "pending"}
            onClick={() => void reading().read()}
          >
            {language.t("orchestra.monitor.dockerRead")}
          </button>
        </div>
      </div>

      <div class="activity-docker-status" role="status">
        <Show when={status()}>
          {(key) => <p class="mx-note">{language.t(key())}</p>}
        </Show>
      </div>

      <Show when={state().cache.failed || state().read.failed}>
        <p class="activity-error" role="alert">
          {language.t("orchestra.monitor.dockerRequestFailed")}
        </p>
      </Show>

      <Show when={snapshot()?.attempt}>
        {(attempt) => (
          <div class="activity-docker-attempt" data-state={attempt().state}>
            <p class="mx-note">
              <span role="status">
                {language.t("orchestra.monitor.dockerAttempt", {
                  state: language.t(`orchestra.monitor.dockerState.${attempt().state}`),
                })}
              </span>
              {" · "}
              {attemptAge()}
            </p>
            <Show when={attempt().gaps.length > 0}>
              <ul class="activity-members">
                <For each={attempt().gaps}>{(gap) => <li>{language.t(`orchestra.monitor.dockerGap.${gap}`)}</li>}</For>
              </ul>
            </Show>
          </div>
        )}
      </Show>

      <Show
        when={shown().length > 0}
        fallback={
          <Show when={inventory() || (snapshot() && !state().read.busy && !state().cache.failed && !state().read.failed)}>
            <div class="mx-empty">
              <strong role="status">
                {language.t(
                  !inventory()
                    ? "orchestra.monitor.dockerUnread"
                    : inventory()?.containers.length === 0
                      ? "orchestra.monitor.dockerEmpty"
                      : "orchestra.monitor.filterMiss",
                )}
              </strong>
              <Show when={!inventory() && !snapshot()?.attempt}>
                <p>{language.t("orchestra.monitor.dockerReadHint")}</p>
              </Show>
            </div>
          </Show>
        }
      >
        <div class="activity-table-scroll">
          <table class="activity-table activity-docker-table">
            <thead>
              <tr>
                <For each={columns}>{(column) => <th scope="col">{language.t(`orchestra.monitor.${column}`)}</th>}</For>
              </tr>
            </thead>
            <tbody>
              <For each={shown()}>
                {(row) => (
                  <tr>
                    <th scope="row" class="activity-docker-name" title={row.containerID}>
                      <Show when={row.name}>{(name) => <span>{name()}</span>}</Show>
                      <code>{row.containerID}</code>
                    </th>
                    <td class="activity-docker-size">{row.sizeText ?? unread()}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      </Show>
      <Show when={snapshot()}>
        <details class="activity-docker-details">
          <summary>{language.t("orchestra.monitor.dockerDetails")}</summary>
          <dl class="activity-docker-provenance">
            <dt>{language.t("orchestra.monitor.dockerCommand")}</dt>
            <dd><code>{snapshot()?.source}</code></dd>
            <dt>{language.t("orchestra.monitor.dockerCoverage")}</dt>
            <dd>{snapshot()?.coverage}</dd>
            <Show when={inventory()?.containers[0]}>
              {(sample) => (
                <>
                  <dt>{language.t("orchestra.monitor.owner")}</dt>
                  <dd>{sample().owner || unread()}</dd>
                  <dt>{language.t("orchestra.monitor.logical")}</dt>
                  <dd>{sample().logical ?? unread()}</dd>
                  <dt>{language.t("orchestra.monitor.unique")}</dt>
                  <dd>{sample().unique}</dd>
                  <dt>{language.t("orchestra.monitor.proof")}</dt>
                  <dd>{language.t("orchestra.monitor.unproved")}</dd>
                </>
              )}
            </Show>
          </dl>
        </details>
      </Show>
    </div>
  )
}
