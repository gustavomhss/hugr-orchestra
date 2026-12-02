import { Icon } from "@orchestra/ui/icon"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@orchestra/ui/v2/dialog-v2"
import { createEffect, createMemo, createUniqueId, For, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useSync } from "@/context/sync"
import { avatarUrl } from "@/orchestra/avatars"
import { tabKeydown } from "@/orchestra/tab-keys"
import { GovernanceRecords, governanceReason } from "./governance-records"
import { maestroCapability, readGovernance, sessionWorking, type ApprovalState } from "./orchestra-governance-data"
import "./orchestra-governance.css"

const approvals = {
  none: "orchestra.governance.approval.none",
  running: "orchestra.governance.approval.running",
  awaiting: "orchestra.governance.approval.awaiting",
  approved: "orchestra.governance.approval.approved",
  declined: "orchestra.governance.approval.declined",
  pending: "orchestra.governance.approval.pending",
  hold: "orchestra.governance.hold.title",
} as const satisfies Record<ApprovalState, string>

const views = [
  { id: "overview", label: "orchestra.governance.view.overview", icon: "dot-grid" },
  { id: "plan", label: "orchestra.governance.view.plan", icon: "brain" },
  { id: "reviews", label: "orchestra.governance.view.reviews", icon: "shield" },
  { id: "history", label: "orchestra.governance.section.approval", icon: "archive" },
] as const

type GovernanceView = (typeof views)[number]["id"]

// Read-only by contract: Maestro records approval only from the user's own reply in Chat.
// Tabs change this historical view; they never grant authorization or change the work.
export function DialogOrchestraGovernance(props: {
  sessionID: string
  current: () => boolean
  dispose: () => void
  onShowMessage: (turnID: string) => void
}) {
  const sync = useSync()()
  const language = useLanguage()
  const id = createUniqueId()
  const [state, setState] = createStore({ view: "overview" as GovernanceView, loadError: false })
  let scroll: HTMLDivElement | undefined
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
  // Streaming prose and unrelated tools do not invalidate the record cards.
  const governance = createMemo(
    () =>
      readGovernance({
        sessionID: props.sessionID,
        working: sessionWorking(sync.data.session_working(props.sessionID), sync.data.load.session_status),
        messages: sync.data.message[props.sessionID] ?? [],
        source: sync.data.session_message[props.sessionID],
        parts: (messageID) => sync.data.part[messageID],
      }),
    undefined,
    { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  )
  const session = () => sync.session.get(props.sessionID)
  const capability = createMemo(() => maestroCapability(sync.data.agent, sync.data.load.agent))
  const waiting = () =>
    (sync.data.permission[props.sessionID]?.length ?? 0) + (sync.data.question[props.sessionID]?.length ?? 0) > 0
  const loaded = () => sync.data.message[props.sessionID] !== undefined
  const partial = () => sync.session.history.more(props.sessionID)
  const loadingEarlier = () => sync.session.history.loading(props.sessionID)
  const empty = () => language.t(partial() ? "orchestra.governance.emptyLoaded" : "orchestra.governance.empty")
  const grounding = () => [governance().catalog, governance().context].filter((record) => record !== undefined)
  const plan = () => [governance().admission, governance().plan].filter((record) => record !== undefined)
  const approval = () => governance().approval
  const counts = () => ({
    overview: governance().records.length,
    plan: plan().length + grounding().length,
    reviews: governance().evidence.length,
    history: governance().trail.length,
  })
  const selectView = (view: GovernanceView, focus = false) => {
    setState("view", view)
    if (scroll) scroll.scrollTop = 0
    if (focus) document.getElementById(`${id}-${view}-tab`)?.focus({ preventScroll: true })
  }
  const loadEarlier = () => {
    setState("loadError", false)
    void sync.session.history.loadMore(props.sessionID).catch((error) => {
      console.error("Failed to load earlier governance messages", error)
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
            description={language.t("orchestra.governance.description")}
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
              onClick={() => selectView(view.id)}
            >
              <Icon name={view.icon} size="small" />
              <span>{language.t(view.label)}</span>
              <Show when={view.id !== "overview" && loaded()}>
                <span class="orchestra-governance-tab-count" aria-hidden="true">
                  {counts()[view.id]}
                </span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <DialogBody class="orchestra-governance-body">
        <div class="orchestra-governance-scroll" ref={scroll}>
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
          <Switch>
            <Match when={capability() === "checking"}>
              <p class="orchestra-governance-note" role="status">
                {language.t("orchestra.governance.checking")}
              </p>
            </Match>
            <Match when={capability() === "unknown"}>
              <p class="orchestra-governance-notice" data-tone="warning" role="status">
                {language.t("orchestra.governance.capabilityUnknown")}
              </p>
            </Match>
            <Match when={capability() === "unavailable"}>
              <div class="orchestra-governance-notice" data-tone="unavailable" data-slot="maestro-unavailable">
                <Icon name="circle-ban-sign" />
                <div>
                  <strong>{language.t("orchestra.governance.unavailable.title")}</strong>
                  <p>{language.t("orchestra.governance.unavailable.body")}</p>
                </div>
              </div>
            </Match>
          </Switch>
          <Show
            when={loaded()}
            fallback={
              <div class="orchestra-governance-loading" role="status" aria-busy="true">
                <Icon name="status-active" />
                <p>{language.t("orchestra.governance.loading")}</p>
              </div>
            }
          >
            <Show when={partial()}>
              <div class="orchestra-governance-notice" data-tone="partial">
                <Icon name="archive" />
                <div>
                  <p>{language.t("orchestra.governance.partial")}</p>
                  <Show when={state.loadError}>
                    <p role="alert">{language.t("orchestra.governance.loadEarlier.failed")}</p>
                  </Show>
                </div>
                <ButtonV2 size="small" variant="neutral" disabled={loadingEarlier()} onClick={loadEarlier}>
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
                  id={`${id}-${view.id}-panel`}
                  role="tabpanel"
                  aria-labelledby={`${id}-${view.id}-tab`}
                  tabIndex={0}
                  hidden={state.view !== view.id}
                >
                  <Show when={state.view === view.id}>
                    <Switch>
                      <Match when={view.id === "overview"}>
                        <div class="orchestra-governance-overview">
                          <div class="orchestra-governance-overview-head">
                            <span class="orchestra-governance-eyebrow">
                              {language.t("orchestra.governance.session")}
                            </span>
                            <h2>
                              <bdi>{session()?.title ?? language.t("orchestra.governance.session.untitled")}</bdi>
                            </h2>
                            <span class="orchestra-governance-note">
                              {language.t("orchestra.governance.overview.description")}
                            </span>
                          </div>
                          <div class="orchestra-governance-summary" data-state={approval().state}>
                            <div class="orchestra-governance-summary-mark" aria-hidden="true">
                              <Icon name={approval().state === "hold" ? "warning" : "shield"} size="large" />
                            </div>
                            <div class="orchestra-governance-summary-main">
                              <span class="orchestra-governance-eyebrow">
                                {language.t("orchestra.governance.latest")}
                              </span>
                              <strong>{language.t(`orchestra.governance.summary.${approval().state}`)}</strong>
                              <p>
                                {language.t(
                                  approval().state === "none" && partial()
                                    ? "orchestra.governance.approval.noneLoaded"
                                    : approvals[approval().state],
                                )}
                              </p>
                              <Show when={approval().record?.state === "hold" ? approval().record : undefined}>
                                {(record) => <p>{governanceReason(language, record())}</p>}
                              </Show>
                              <Show when={approval().record?.state === "recorded"}>
                                <p class="orchestra-governance-note">
                                  {language.t("orchestra.governance.currentness")}
                                </p>
                              </Show>
                            </div>
                          </div>
                          <div class="orchestra-governance-guide-grid">
                            <For each={views.filter((item) => item.id !== "overview")}>
                              {(item) => (
                                <button
                                  type="button"
                                  class="orchestra-governance-guide"
                                  onClick={() => selectView(item.id, true)}
                                >
                                  <span class="orchestra-governance-guide-top">
                                    <Icon name={item.icon} />
                                    <span class="orchestra-governance-guide-count" aria-hidden="true">
                                      {counts()[item.id]}
                                    </span>
                                  </span>
                                  <strong>{language.t(item.label)}</strong>
                                  <span>{language.t(`orchestra.governance.guide.${item.id}`)}</span>
                                  <Icon name="arrow-right" size="small" />
                                </button>
                              )}
                            </For>
                          </div>
                          <details class="orchestra-governance-session">
                            {/* Kobalte's focus scope needs explicit tabindex to include native summary controls. */}
                            <summary tabIndex={0}>
                              <Icon name="server" size="small" />
                              {language.t("orchestra.governance.session.details")}
                              <Icon name="chevron-down" size="small" />
                            </summary>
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
                                  <code dir="ltr" title={session()?.projectID}>
                                    {session()?.projectID ?? language.t("orchestra.governance.unknown")}
                                  </code>
                                </dd>
                              </div>
                              <div>
                                <dt>{language.t("orchestra.governance.directory")}</dt>
                                <dd>
                                  <code dir="ltr" title={session()?.directory}>
                                    {session()?.directory ?? language.t("orchestra.governance.unknown")}
                                  </code>
                                </dd>
                              </div>
                              <Show when={capability() === "available"}>
                                <div>
                                  <dt>{language.t("orchestra.governance.agent")}</dt>
                                  <dd>
                                    <span>{language.t("orchestra.governance.agent.available")}</span>
                                  </dd>
                                </div>
                              </Show>
                            </dl>
                          </details>
                        </div>
                      </Match>
                      <Match when={view.id === "plan"}>
                        <div class="orchestra-governance-sections">
                          <section class="orchestra-governance-section" aria-labelledby={`${id}-plan`}>
                            <div class="orchestra-governance-section-head">
                              <Icon name="bullet-list" />
                              <h3 id={`${id}-plan`}>{language.t("orchestra.governance.section.plan")}</h3>
                            </div>
                            <GovernanceRecords records={plan()} empty={empty()} onShow={props.onShowMessage} />
                            <p class="orchestra-governance-note">
                              {language.t("orchestra.governance.workCard.unavailable")}
                            </p>
                          </section>
                          <section class="orchestra-governance-section" aria-labelledby={`${id}-grounding`}>
                            <div class="orchestra-governance-section-head">
                              <Icon name="brain" />
                              <h3 id={`${id}-grounding`}>{language.t("orchestra.governance.section.grounding")}</h3>
                            </div>
                            <GovernanceRecords records={grounding()} empty={empty()} onShow={props.onShowMessage} />
                            <dl class="orchestra-governance-facts">
                              <div>
                                <dt>{language.t("orchestra.governance.own")}</dt>
                                <dd>
                                  <span>{language.t("orchestra.governance.own.unknown")}</span>
                                </dd>
                              </div>
                            </dl>
                            <Show when={governance().context?.state === "recorded"}>
                              <p class="orchestra-governance-note">{language.t("orchestra.governance.currentness")}</p>
                            </Show>
                          </section>
                        </div>
                      </Match>
                      <Match when={view.id === "reviews"}>
                        <section class="orchestra-governance-section" aria-labelledby={`${id}-evidence`}>
                          <div class="orchestra-governance-section-head">
                            <Icon name="shield" />
                            <h3 id={`${id}-evidence`}>{language.t("orchestra.governance.section.evidence")}</h3>
                          </div>
                          <p class="orchestra-governance-note">
                            {language.t("orchestra.governance.reviews.description")}
                          </p>
                          <GovernanceRecords
                            records={governance().evidence}
                            empty={empty()}
                            onShow={props.onShowMessage}
                          />
                          <p class="orchestra-governance-note">
                            {language.t("orchestra.governance.evidence.unavailable")}
                          </p>
                        </section>
                      </Match>
                      <Match when={view.id === "history"}>
                        <section class="orchestra-governance-section" aria-labelledby={`${id}-approval`}>
                          <div class="orchestra-governance-section-head">
                            <Icon name="archive" />
                            <h3 id={`${id}-approval`}>{language.t("orchestra.governance.section.approval")}</h3>
                          </div>
                          <p class="orchestra-governance-note">{language.t("orchestra.governance.approval.note")}</p>
                          <GovernanceRecords
                            records={governance().trail}
                            empty={empty()}
                            onShow={props.onShowMessage}
                          />
                        </section>
                      </Match>
                    </Switch>
                  </Show>
                </div>
              )}
            </For>
          </Show>
          <details class="orchestra-governance-reader" data-slot="reader-unavailable">
            <summary tabIndex={0}>
              <Icon name="archive" size="small" />
              <span>{language.t("orchestra.governance.historical")}</span>
              <span class="orchestra-governance-note">{language.t("orchestra.governance.readOnly")}</span>
              <Icon name="chevron-down" size="small" />
            </summary>
            <div>
              <strong>{language.t("orchestra.governance.reader.title")}</strong>
              <p>{language.t("orchestra.governance.reader.body")}</p>
            </div>
          </details>
        </div>
      </DialogBody>
    </Dialog>
  )
}
