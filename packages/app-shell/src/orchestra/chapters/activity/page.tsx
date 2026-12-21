import { createEffect, createSignal, For, lazy, on, Show, Suspense } from "solid-js"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { type ServerSDK, useServerSDK } from "@/context/server-sdk"
import type { ChapterPageProps } from "@/orchestra/chapter-route"
import { tabKeydown } from "@/orchestra/tab-keys"
import { MxPage } from "../kit"
import { tabs, type Tab } from "./reading"
import { ActivityTrees } from "./trees"
import "./activity.css"

const ActivityDisk = lazy(async () => {
  const { ActivityDisk } = await import("./disk")
  return { default: ActivityDisk }
})
const ActivityDocker = lazy(async () => {
  const { ActivityDocker } = await import("./docker")
  return { default: ActivityDocker }
})
const ActivityExternalCaches = lazy(async () => {
  const { ActivityExternalCaches } = await import("./external-caches")
  return { default: ActivityExternalCaches }
})
const ActivityInOut = lazy(async () => {
  const [{ ActivityPlan }, { ActivityMoveSection }] = await Promise.all([import("./plan"), import("./move")])
  return {
    default: (props: { query: string }) => (
      <>
        <ActivityPlan query={props.query} />
        <ActivityMoveSection query={props.query} />
      </>
    ),
  }
})
const ActivityQuarantine = lazy(async () => {
  const { ActivityQuarantine } = await import("./quarantine")
  return { default: ActivityQuarantine }
})
const ActivityWorktrees = lazy(async () => {
  const { ActivityWorktrees } = await import("./worktrees")
  return { default: ActivityWorktrees }
})

export default function ActivityPage(_props: ChapterPageProps) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const [state, setState] = createStore({ tab: "Trees" as Tab, filters: {} as Partial<Record<Tab, string>> })
  const [measureFor, setMeasureFor] = createSignal<ServerSDK>()
  createEffect(on(sdk, () => setMeasureFor(undefined), { defer: true }))
  const query = () => state.filters[state.tab] ?? ""
  const filterLabel = () => language.t("orchestra.monitor.filterInTab", { category: state.tab })
  let panel: HTMLDivElement | undefined
  let filter: HTMLInputElement | undefined
  let tabList: HTMLDivElement | undefined

  function selectTab(tab: Tab) {
    setState("tab", tab)
    panel?.closest<HTMLElement>('[data-mx-page="activity"]')?.scrollTo({ top: 0 })
    tabList?.children[tabs.indexOf(tab)]?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
  }

  function readCache() {
    setMeasureFor(sdk())
    selectTab("Cache")
    panel?.focus({ preventScroll: true })
  }

  const diskRoot = (): ActivityMonitor.DiskRootID | undefined =>
    state.tab === "Cache"
      ? "cache"
      : state.tab === "Temporary"
        ? "temporary"
        : state.tab === "Logs"
          ? "logs"
          : undefined
  return (
    <MxPage
      id="activity"
      title={language.t("orchestra.monitor.title")}
      description={language.t("orchestra.monitor.description")}
    >
      <div class="activity-navigation">
        <div
          ref={tabList}
          class="activity-tabs"
          role="tablist"
          aria-label={language.t("orchestra.monitor.tabs")}
          onKeyDown={tabKeydown}
        >
          <For each={tabs}>
            {(name) => (
              <button
                id={`activity-tab-${tabs.indexOf(name)}`}
                type="button"
                role="tab"
                class="activity-tab"
                tabindex={state.tab === name ? 0 : -1}
                aria-selected={state.tab === name}
                aria-controls="activity-panel"
                onClick={() => {
                  if (state.tab === name) return
                  setMeasureFor(undefined)
                  selectTab(name)
                }}
              >
                {name}
              </button>
            )}
          </For>
        </div>
        <div class="activity-filter">
          <input
            ref={filter}
            class="mx-search"
            type="search"
            dir="auto"
            value={query()}
            aria-label={filterLabel()}
            placeholder={filterLabel()}
            onInput={(event) => setState("filters", state.tab, event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.isComposing || !query()) return
              event.preventDefault()
              event.stopPropagation()
              setState("filters", state.tab, "")
            }}
          />
          <Show when={query()}>
            <button type="button" class="mx-btn" onClick={() => {
              setState("filters", state.tab, "")
              filter?.focus()
            }}>
              {language.t("orchestra.monitor.clearFilter")}
            </button>
          </Show>
        </div>
      </div>
      <div ref={panel} id="activity-panel" role="tabpanel" aria-labelledby={`activity-tab-${tabs.indexOf(state.tab)}`} tabindex={0}>
        <Suspense fallback={
          <div class="activity-panel-status" role="status">{language.t("orchestra.monitor.openingTab")}</div>
        }>
          <Show when={diskRoot()} keyed>
            {(rootID) => <ActivityDisk rootID={rootID} query={query()} measureFor={measureFor()} />}
          </Show>
          <Show when={state.tab === "Cache"}>
            <ActivityExternalCaches query={query()} />
          </Show>
          <Show when={state.tab === "Trees"}>
            <ActivityTrees query={query()} onReadCache={readCache} />
          </Show>
          <Show when={state.tab === "Worktrees"}>
            <ActivityWorktrees query={query()} />
          </Show>
          <Show when={state.tab === "Docker"}>
            <ActivityDocker query={query()} />
          </Show>
          <Show when={state.tab === "IN/OUT"}>
            <ActivityInOut query={query()} />
          </Show>
          <Show when={state.tab === "Quarantine"}>
            <ActivityQuarantine query={query()} />
          </Show>
        </Suspense>
      </div>
    </MxPage>
  )
}
