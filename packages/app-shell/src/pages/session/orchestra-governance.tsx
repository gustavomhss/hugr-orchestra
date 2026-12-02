import { useNavigate } from "@solidjs/router"
import { Icon } from "@orchestra/ui/icon"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@orchestra/ui/v2/dialog-v2"
import { createEffect, createMemo, createUniqueId, For, Match, onCleanup, Show, Switch } from "solid-js"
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
  { id: "work", label: "orchestra.governance.view.work", icon: "branch" },
  { id: "plan", label: "orchestra.governance.view.plan", icon: "brain" },
  { id: "reviews", label: "orchestra.governance.view.reviews", icon: "shield" },
  { id: "history", label: "orchestra.governance.section.approval", icon: "archive" },
] as const

type GovernanceView = (typeof views)[number]["id"]

// This reader follows one conversation. Selecting a retained record never authorizes or changes work.
export function DialogOrchestraGovernance(props: {
  sessionID: string
  current: () => boolean
  dispose: () => void
  onShowMessage: (turnID: string) => void
}) {
  const sync = useSync()()
  const language = useLanguage()
  const serverSDK = useServerSDK()
  const navigate = useNavigate()
  const id = createUniqueId()
  const [state, setState] = createStore({ view: "work" as GovernanceView, loadError: false })
  createEffect(() => {
    if (!props.current()) props.dispose()
  })
  const origin = document.activeElement
  onCleanup(() =>
    requestAnimationFrame(() => {
      if (!props.current()) return
      if (!(origin instanceof HTMLElement) || !origin.isConnected) return
      if (document.activeElement && document.activeElement !== document.body) return
      origin.focus({ preventScroll: true })
    }),
  )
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
  const counts = () => ({
    work: tasks().length,
    plan: plan().length,
    reviews: records().governance.evidence.length,
    history: records().governance.trail.length,
  })
  const loadEarlier = () => {
    setState("loadError", false)
    void sync.session.history.loadMore(props.sessionID).catch((error) => {
      console.error("Failed to load earlier Maestro messages", error)
      if (props.current()) setState("loadError", true)
    })
  }

  return (
    <Dialog fit containerClass="orchestra-governance-dialog">
      <DialogHeader>
        <div class="orchestra-governance-identity">
          <img class="orchestra-governance-portrait" src={avatarUrl("lib:seat-maestro")} alt="" />
          <DialogTitleGroup
            title={language.t("orchestra.governance.title")}
            description={<bdi>{session()?.title ?? language.t("orchestra.governance.session.untitled")}</bdi>}
          />
        </div>
      </DialogHeader>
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
              onClick={() => setState("view", view.id)}
            >
              <Icon name={view.icon} size="small" />
              <span>{language.t(view.label)}</span>
              <Show when={loaded() && counts()[view.id] > 0}>
                <span class="orchestra-governance-tab-count" aria-hidden="true">
                  {counts()[view.id]}
                </span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <DialogBody class="orchestra-governance-body">
        <Show when={waiting()}>
          <div class="orchestra-governance-notice" data-tone="warning" role="status">
            <Icon name="warning" />
            <div>
              <strong>{language.t("orchestra.governance.waiting.title")}</strong>
              <p>{language.t("orchestra.governance.waiting.body")}</p>
            </div>
            <ButtonV2 size="small" variant="neutral" onClick={props.dispose}>
              <bdi>{language.t("orchestra.governance.waiting.action")}</bdi>
            </ButtonV2>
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
            <ButtonV2 size="small" variant="ghost" disabled={loadingEarlier()} onClick={loadEarlier}>
              <bdi>
                {language.t(
                  loadingEarlier() ? "orchestra.governance.loadingEarlier" : "orchestra.governance.loadEarlier",
                )}
              </bdi>
            </ButtonV2>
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
              <Show when={state.view === view.id}>
                <Show
                  when={loaded()}
                  fallback={
                    <div class="orchestra-governance-empty" role="status" aria-busy="true">
                      <p>{language.t("orchestra.governance.loading")}</p>
                    </div>
                  }
                >
                  <Switch>
                    <Match when={state.view === "work"}>
                      <MaestroWork
                        tasks={tasks()}
                        records={records().work}
                        partial={partial()}
                        onShow={props.onShowMessage}
                        onOpen={openTask}
                        onChat={props.dispose}
                      />
                    </Match>
                    <Match when={state.view === "plan"}>
                      <GovernanceRecords records={plan()} empty={empty()} onShow={props.onShowMessage} />
                    </Match>
                    <Match when={state.view === "reviews"}>
                      <GovernanceRecords
                        records={records().governance.evidence}
                        empty={empty()}
                        onShow={props.onShowMessage}
                      />
                    </Match>
                    <Match when={state.view === "history"}>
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
      </DialogBody>
      <details class="orchestra-governance-session">
        <summary tabIndex={0}>
          <Icon name="server" size="small" />
          {language.t("orchestra.governance.session.details")}
          <Icon name="chevron-down" size="small" />
        </summary>
        <div class="maestro-session-details">
          <dl class="orchestra-governance-facts">
            <div>
              <dt>{language.t("orchestra.governance.session")}</dt>
              <dd>
                <code dir="ltr" title={props.sessionID}>
                  {props.sessionID}
                </code>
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
        </div>
      </details>
    </Dialog>
  )
}
