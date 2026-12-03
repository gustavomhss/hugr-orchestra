import { useNavigate } from "@solidjs/router"
import { Icon } from "@orchestra/ui/icon"
import { Popover } from "@orchestra/ui/popover"
import { createEffect, createMemo, createUniqueId, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useSync } from "@/context/sync"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import { sessionHref } from "@/utils/session-route"
import { avatarUrl } from "@/orchestra/avatars"
import { tabKeydown } from "@/orchestra/tab-keys"
import { GovernanceRecords } from "./governance-records"
import { MaestroWork } from "./maestro-work"
import { deriveTasks, summarizeTasks, type TasksItem } from "./tasks-data"
import { maestroCapability, readDelegations, readGovernance, sessionWorking } from "./orchestra-governance-data"
import "./orchestra-governance.css"

const views = [
  { id: "work", label: "orchestra.governance.view.work", compact: "orchestra.governance.view.work" },
  { id: "plan", label: "orchestra.governance.view.plan", compact: "orchestra.governance.view.plan.compact" },
  { id: "reviews", label: "orchestra.governance.view.reviews", compact: "orchestra.governance.view.reviews" },
  {
    id: "history",
    label: "orchestra.governance.section.approval",
    compact: "orchestra.governance.view.history.compact",
  },
] as const

type GovernanceView = (typeof views)[number]["id"]

// This reader follows one conversation. Selecting a retained record never authorizes or changes work.
export function OrchestraGovernanceWorkspace(props: {
  sessionID: string
  current: () => boolean
  dispose: () => void
  onShowMessage: (turnID: string) => void
  loadError: unknown
  retrying: boolean
  onRetry: () => void
}) {
  const sync = useSync()()
  const language = useLanguage()
  const serverSDK = useServerSDK()
  const navigate = useNavigate()
  const id = createUniqueId()
  const [state, setState] = createStore({
    view: "work" as GovernanceView,
    visited: { work: true, plan: false, reviews: false, history: false },
    loadError: false,
  })
  createEffect(() => {
    if (!props.current()) props.dispose()
  })
  // Streaming prose and unrelated tools do not remount the selected result or its disclosures.
  const records = createMemo(
    () => {
      const input = {
        sessionID: props.sessionID,
        working: sessionWorking(sync.data.session_working(props.sessionID), sync.data.load.session_status),
        messages: sync.data.message[props.sessionID] ?? [],
        source: sync.data.session_message[props.sessionID],
        parts: (messageID: string) => sync.data.part[messageID],
      }
      return { governance: readGovernance(input), work: readDelegations(input) }
    },
    undefined,
    { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  )
  const tasks = createMemo(() => {
    const summary = summarizeTasks(
      deriveTasks({
        scope: serverSDK().scope,
        sessionID: props.sessionID,
        sessions: sync.data.session,
        message: sync.data.message,
        part: sync.data.part,
        status: sync.data.session_status,
        statusReady: sync.data.load.session_status === "ready",
        permission: sync.data.permission,
        question: sync.data.question,
        agents: sync.data.agent,
        loaded: sync.session.history.loaded,
        more: sync.session.history.more,
      }),
    )
    return [...summary.running, ...summary.finished]
  })
  const openTask = (item: TasksItem) => {
    if (!props.current() || !tasks().some((current) => current.key === item.key)) return
    props.dispose()
    navigate(sessionHref(ServerConnection.key(serverSDK().server), item.childId ?? item.sessionId))
  }
  const session = () => sync.session.get(props.sessionID)
  const capability = createMemo(() => maestroCapability(sync.data.agent, sync.data.load.agent))
  const waiting = () =>
    (sync.data.permission[props.sessionID]?.length ?? 0) + (sync.data.question[props.sessionID]?.length ?? 0) > 0
  const loaded = () => sync.data.message[props.sessionID] !== undefined
  const partial = () => sync.session.history.more(props.sessionID)
  const loadingEarlier = () => sync.session.history.loading(props.sessionID)
  const empty = () => language.t(partial() ? "orchestra.governance.emptyLoaded" : "orchestra.governance.empty")
  const plan = () => {
    const latest = records().governance.plan
    return [
      ...(latest ? [latest] : []),
      ...records()
        .governance.records.filter(
          (record) => record.key !== latest?.key && ["admission", "plan", "catalog", "context"].includes(record.kind),
        )
        .toReversed(),
    ]
  }
  const loadEarlier = () => {
    setState("loadError", false)
    void sync.session.history.loadMore(props.sessionID).catch((error) => {
      console.error("Failed to load earlier Maestro messages", error)
      if (props.current()) setState("loadError", true)
    })
  }

  return (
    <section
      class="mx-page orchestra-governance-workspace"
      id={`${id}-workspace`}
      data-component="maestro-workspace"
      role="region"
      aria-label={language.t("orchestra.governance.title")}
    >
      <div class="maestro-workspace-inner">
        <header class="maestro-workspace-heading">
          <div class="orchestra-governance-identity">
            <img class="orchestra-governance-portrait" src={avatarUrl("lib:seat-maestro")} alt="" />
            <div class="maestro-workspace-title">
              <div class="maestro-workspace-context">
                <span>{language.t("orchestra.governance.title")}</span>
                <Popover
                  triggerAs="button"
                  triggerProps={{ type: "button", class: "maestro-session-trigger" }}
                  trigger={
                    <>
                      {language.t("orchestra.governance.session.details")}
                      <Icon name="chevron-down" size="small" />
                    </>
                  }
                  title={language.t("orchestra.governance.session.details")}
                  placement="bottom-start"
                  portal={false}
                  gutter={10}
                  class="maestro-session-popover"
                >
                  <dl class="orchestra-governance-facts">
                    <div>
                      <dt>{language.t("orchestra.governance.session")}</dt>
                      <dd>
                        <code dir="ltr">{props.sessionID}</code>
                      </dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.governance.project")}</dt>
                      <dd>
                        <code dir="ltr">{session()?.projectID ?? language.t("orchestra.governance.unknown")}</code>
                      </dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.governance.directory")}</dt>
                      <dd>
                        <code dir="ltr">{session()?.directory ?? language.t("orchestra.governance.unknown")}</code>
                      </dd>
                    </div>
                  </dl>
                  <p
                    class="orchestra-governance-note"
                    data-slot={capability() === "unavailable" ? "maestro-unavailable" : undefined}
                  >
                    {language.t(
                      capability() === "available"
                        ? "orchestra.governance.agent.available"
                        : capability() === "checking"
                          ? "orchestra.governance.checking"
                          : capability() === "unknown"
                            ? "orchestra.governance.capabilityUnknown"
                            : "orchestra.governance.unavailable.title",
                    )}
                  </p>
                  <p class="orchestra-governance-note" data-slot="reader-unavailable">
                    {language.t("orchestra.governance.reader.body")}
                  </p>
                  <p class="orchestra-governance-note">{language.t("orchestra.governance.approval.note")}</p>
                </Popover>
              </div>
              <h1 data-slot="maestro-context">
                <bdi>{session()?.title ?? language.t("orchestra.governance.session.untitled")}</bdi>
              </h1>
            </div>
          </div>
          <button
            type="button"
            class="mx-btn primary maestro-workspace-chat"
            aria-label={language.t("orchestra.governance.workspace.chat")}
            title={language.t("orchestra.governance.workspace.chat")}
            onClick={props.dispose}
          >
            <span>{language.t("orchestra.governance.workspace.chat")}</span>
            <Icon name="arrow-right" size="small" />
          </button>
        </header>
        <div class="maestro-workspace-panel">
          <div
            class="orchestra-governance-tabs"
            role="tablist"
            aria-label={language.t("orchestra.governance.views")}
            onKeyDown={tabKeydown}
          >
            <For each={views}>
              {(view) => (
                <button
                  type="button"
                  role="tab"
                  id={`${id}-${view.id}-tab`}
                  aria-selected={state.view === view.id}
                  aria-controls={`${id}-${view.id}-panel`}
                  tabIndex={state.view === view.id ? 0 : -1}
                  onClick={() => {
                    setState("visited", view.id, true)
                    setState("view", view.id)
                  }}
                >
                  <span class="maestro-tab-full">{language.t(view.label)}</span>
                  <span class="maestro-tab-compact">{language.t(view.compact)}</span>
                </button>
              )}
            </For>
          </div>
          <div class="orchestra-governance-body">
            <Show when={props.loadError}>
              <div class="orchestra-governance-notice" data-tone="warning" role="alert">
                <Icon name="warning" />
                <div>
                  <strong>{language.t("orchestra.chat.loadFailed.title")}</strong>
                  <p>{language.t("orchestra.chat.loadFailed.description")}</p>
                </div>
                <button type="button" class="mx-btn" disabled={props.retrying} onClick={props.onRetry}>
                  {language.t("orchestra.chat.loadFailed.retry")}
                </button>
              </div>
            </Show>
            <Show when={waiting()}>
              <div class="orchestra-governance-notice" data-tone="warning" role="status">
                <Icon name="warning" />
                <div>
                  <strong>{language.t("orchestra.governance.waiting.title")}</strong>
                  <p>{language.t("orchestra.governance.waiting.body")}</p>
                </div>
                <button type="button" class="mx-btn" onClick={props.dispose}>
                  <bdi>{language.t("orchestra.governance.waiting.action")}</bdi>
                </button>
              </div>
            </Show>
            <Show when={partial()}>
              <div class="orchestra-governance-notice" data-tone="partial">
                <div>
                  <p>{language.t("orchestra.governance.partial")}</p>
                  <Show when={state.loadError}>
                    <p role="alert">{language.t("orchestra.governance.loadEarlier.failed")}</p>
                  </Show>
                </div>
                <button type="button" class="mx-btn" disabled={loadingEarlier()} onClick={loadEarlier}>
                  <bdi>
                    {language.t(
                      loadingEarlier() ? "orchestra.governance.loadingEarlier" : "orchestra.governance.loadEarlier",
                    )}
                  </bdi>
                </button>
              </div>
            </Show>
            <For each={views}>
              {(view) => (
                <div
                  class="maestro-view"
                  id={`${id}-${view.id}-panel`}
                  role="tabpanel"
                  aria-labelledby={`${id}-${view.id}-tab`}
                  tabIndex={0}
                  hidden={state.view !== view.id}
                >
                  <Show when={state.visited[view.id]}>
                    <Show
                      when={loaded()}
                      fallback={
                        <Show when={!props.loadError}>
                          <div class="mx-empty orchestra-governance-empty" role="status" aria-busy="true">
                            <p>{language.t("orchestra.governance.loading")}</p>
                          </div>
                        </Show>
                      }
                    >
                      <Switch>
                        <Match when={view.id === "work"}>
                          <MaestroWork
                            tasks={tasks()}
                            records={records().work}
                            agents={sync.data.agent}
                            partial={partial()}
                            onShow={props.onShowMessage}
                            onOpen={openTask}
                            onChat={props.dispose}
                          />
                        </Match>
                        <Match when={view.id === "plan"}>
                          <GovernanceRecords records={plan()} empty={empty()} onShow={props.onShowMessage} />
                        </Match>
                        <Match when={view.id === "reviews"}>
                          <GovernanceRecords
                            records={records().governance.evidence}
                            empty={empty()}
                            onShow={props.onShowMessage}
                          />
                        </Match>
                        <Match when={view.id === "history"}>
                          <p class="maestro-history-note">{language.t("orchestra.governance.currentness")}</p>
                          <GovernanceRecords
                            records={records().governance.trail}
                            empty={empty()}
                            onShow={props.onShowMessage}
                          />
                        </Match>
                      </Switch>
                    </Show>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>
      </div>
    </section>
  )
}
