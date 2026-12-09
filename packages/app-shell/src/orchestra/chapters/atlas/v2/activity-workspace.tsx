import { createMemo, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasHostPrepareInput, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { useLanguage } from "@/context/language"
import { agentKey } from "../../../../context/agent-identity"
import { useSync } from "../../../../context/sync"
import { useAtlas } from "../atlas-context"
import type { AtlasEvent } from "../atlas-model"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { seatName } from "../kit/format"
import { eventText } from "../views/activity-data"
import { investigationHref, memoryResumePatch } from "./state"
import { AtlasNativeHistory } from "./activity-history"
import { AtlasOperationReceipts } from "./activity-receipts"
import { ActivityTime } from "./activity-time"
import { KnowledgeEmpty, KnowledgeHeader, type AtlasKnowledgeViewProps } from "./knowledge-primitives"

const FILTERS = [
  ["all", "orchestra.atlas.activity.show.all"],
  ["reads", "orchestra.atlas.activity.show.reads"],
  ["memory", "orchestra.atlas.activity.show.memory"],
  ["holds", "orchestra.atlas.activity.show.holds"],
  ["ownership", "orchestra.atlas.v2.ownership"],
  ["code", "orchestra.atlas.activity.show.code"],
] as const

export type AtlasActivityWorkspaceProps = AtlasKnowledgeViewProps & {
  preparation?: AtlasHostPrepareInput
  receipts?: readonly AtlasHostReceipt[]
  events?: readonly AtlasEvent[]
  receiptsAvailable?: boolean
  loading?: boolean
  error?: string
  onRetry?: () => void
  onOpenSession?: (id: string) => void
  onOpenOperation?: (id: string) => void
}

export function AtlasActivityWorkspace(props: AtlasActivityWorkspaceProps) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sync = useSync()
  const memberName = (id: string) => id === "orch"
    ? language.t("orchestra.atlas.memory.projectLogbook")
    : sync().data.agent.find((agent) => agentKey(agent) === id)?.name ?? seatName(id)
  const filtersId = createUniqueId()
  const controls: { toggle?: HTMLButtonElement; all?: HTMLButtonElement } = {}
  const [page, setPage] = createStore({ count: 40, filtersOpen: false })
  const filter = () => FILTERS.find(([id]) => id === props.route.query.show)?.[0] ?? "all"
  const session = () => props.route.query.activitySession?.trim() ?? ""
  const member = () => props.route.query.activityMember
  const task = () => props.route.query.activityTask?.trim()
  const activeFilters = () => [filter() !== "all", !!member(), !!task(), !!session()].filter(Boolean).length
  const clearFilters = () => {
    setPage("count", 40)
    atlas.setQuery({ show: "all", activityMember: undefined, activityTask: undefined, activitySession: undefined })
    queueMicrotask(() => (controls.toggle?.getClientRects().length ? controls.toggle : controls.all)?.focus())
  }
  const receipts = createMemo(() =>
    [...(props.receipts ?? [])]
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .filter(
        (receipt) =>
          (!session() || receipt.sessionId === session()) &&
          (filter() === "all" ||
            (filter() === "reads" && receipt.kind === "context") ||
            (filter() === "memory" && receipt.kind === "resume") ||
            (filter() === "ownership" && receipt.kind === "ownership")),
      ),
  )
  const events = createMemo(() =>
    [...(props.events ?? [])]
      .sort((a, b) => b.at - a.at)
      .filter(
        (event) =>
          filter() === "all" ||
          (filter() === "reads" && event.kind === "read") ||
          (filter() === "holds" && event.kind === "hold") ||
          (filter() === "memory" && (event.kind === "memory" || event.kind === "resume")),
      ),
  )
  const code = () => props.model.codeChanges()
  const refresh = () => {
    atlas.refresh()
    props.onRetry?.()
  }
  return (
    <section
      class="atlas-v2 atk-page"
      data-atlas-v2="activity-workspace"
      aria-busy={!!props.loading || atlas.controller.state.loading}
    >
      <KnowledgeHeader
        eyebrow={language.t("orchestra.atlas.v2.nav.operations")}
        title={language.t("orchestra.atlas.activity.title")}
        description={language.t("orchestra.atlas.knowledge.activityDescription")}
        icon="history"
        actions={
          <Btn
            label={language.t("orchestra.atlas.knowledge.refresh")}
            icon="refresh"
            disabled={props.loading || atlas.controller.state.loading}
            onClick={refresh}
          />
        }
      />
      <div class="atk-activity-controls" data-open={page.filtersOpen || undefined}>
        <button
          type="button"
          class="atk-activity-filter-toggle"
          data-atlas-activity-filters-toggle
          ref={(element) => (controls.toggle = element)}
          aria-expanded={page.filtersOpen}
          aria-controls={filtersId}
          onClick={() => setPage("filtersOpen", !page.filtersOpen)}
        >
          <span>{language.t("orchestra.atlas.knowledge.activityFilter")}</span>
          <small>
            {activeFilters() === 0
              ? language.t("orchestra.atlas.activity.filtersActive.none")
              : language.plural("orchestra.atlas.activity.filtersActive", activeFilters(), { n: activeFilters() })}
          </small>
          <Icon name="chev" />
        </button>
        <div class="atk-activity-filter-fields" id={filtersId}>
          <div class="atk-filter-row" role="group" aria-label={language.t("orchestra.atlas.knowledge.activityFilter")}>
            <For each={FILTERS}>
              {([id, label]) => (
                <button
                  type="button"
                  aria-pressed={filter() === id}
                  ref={(element) => { if (id === "all") controls.all = element }}
                  onClick={() => {
                    setPage("count", 40)
                    atlas.setQuery({
                      show: id,
                      ...(id !== "all" && id !== "memory" ? { activityMember: undefined, activityTask: undefined } : {}),
                      ...(id === "code" ? { activitySession: undefined } : {}),
                    })
                  }}
                >
                  {language.t(label)}
                </button>
              )}
            </For>
          </div>
          <div class="atk-history-filters">
            <label class="atk-select">
              <span>{language.t("orchestra.atlas.knowledge.memoryMember")}</span>
              <select
                value={member() ?? ""}
                onChange={(event) =>
                  atlas.setQuery({ activityMember: event.currentTarget.value, activitySession: undefined, show: "memory" })
                }
              >
                <option value="">{language.t("orchestra.atlas.knowledge.allMembers")}</option>
                <For each={Object.keys(props.model.R.memory)}>{(id) => <option value={id} dir="auto">{memberName(id)}</option>}</For>
              </select>
            </label>
            <label class="atk-search">
              <Icon name="search" />
              <input
                type="search"
                dir="ltr"
                spellcheck={false}
                autocomplete="off"
                value={task() ?? ""}
                placeholder={language.t("orchestra.atlas.knowledge.filterTask")}
                aria-label={language.t("orchestra.atlas.knowledge.filterTask")}
                onInput={(event) =>
                  atlas.setQuery({ activityTask: event.currentTarget.value, activitySession: undefined, show: "memory" })
                }
              />
            </label>
            <label class="atk-search">
              <Icon name="search" />
              <input
                type="search"
                dir="ltr"
                spellcheck={false}
                autocomplete="off"
                value={session()}
                placeholder={language.t("orchestra.atlas.knowledge.filterSession")}
                aria-label={language.t("orchestra.atlas.knowledge.filterSession")}
                onInput={(event) =>
                  atlas.setQuery({
                    activitySession: event.currentTarget.value,
                    activityMember: undefined,
                    activityTask: undefined,
                    show: "all",
                  })
                }
              />
            </label>
          </div>
        </div>
        <Show when={activeFilters()}>
          <ul class="atk-active-filters" aria-label={language.t("orchestra.atlas.knowledge.activeActivityFilters")}>
            <Show when={filter() !== "all"}>
              <li>{language.t("orchestra.atlas.knowledge.activityCategoryFilter", {
                value: language.t(FILTERS.find(([id]) => id === filter())![1]),
              })}</li>
            </Show>
            <Show when={member()}>{(value) => <li>{language.t("orchestra.atlas.knowledge.activityMemberFilter", { value: memberName(value()) })}</li>}</Show>
            <Show when={task()}>{(value) => <li>{language.t("orchestra.atlas.knowledge.activityTaskFilter", { value: value() })}</li>}</Show>
            <Show when={session()}>{(value) => <li>{language.t("orchestra.atlas.knowledge.activitySessionFilter", { value: value() })}</li>}</Show>
          </ul>
        </Show>
      </div>
      <Show when={props.error}>
        <div class="atk-error" role="alert">
          <span dir="auto">{props.error}</span>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={refresh} />
        </div>
      </Show>
      <Show when={props.loading}>
        <p class="atk-footnote" role="status">
          {language.t("orchestra.atlas.knowledge.loadingActivity")}
        </p>
      </Show>
      <Show when={!props.loading && atlas.controller.state.loading}>
        <p class="atk-footnote" role="status">
          {language.t("orchestra.atlas.knowledge.loadingDeliveryLog")}
        </p>
      </Show>
      <Show when={filter() !== "code" && !member() && !task()}>
        <AtlasOperationReceipts
          receipts={receipts().slice(0, page.count)}
          available={props.receiptsAvailable}
          loading={props.loading}
          filtered={activeFilters() > 0}
          onClearFilters={clearFilters}
          onOpenSession={props.onOpenSession}
          onOpenOperation={props.onOpenOperation}
        />
        <Show when={receipts().length > page.count}>
          <footer class="atk-collection-foot">
            <Btn
              label={language.t("orchestra.atlas.knowledge.more")}
              onClick={() => setPage("count", page.count + 40)}
            />
          </footer>
        </Show>
      </Show>
      <Show when={filter() !== "code" && props.events !== undefined && !member() && !task() && !session()}>
        <Show
          when={props.receiptsAvailable}
          fallback={
            <div class="atk-notice" role="status">
              <Icon name="info" />
              <span>{language.t("orchestra.atlas.knowledge.receiptsUnavailable")}</span>
            </div>
          }
        >
          <section class="atk-recorded-actions" aria-label={language.t("orchestra.atlas.activity.agentActions")}>
            <div class="atk-section-title">
              <h2>{language.t("orchestra.atlas.activity.agentActions")}</h2>
            </div>
            <div class="atk-timeline">
              <For
                each={events().slice(0, page.count)}
                fallback={
                  <KnowledgeEmpty
                    title={language.t(activeFilters() ? "orchestra.atlas.knowledge.activityFilteredEmpty" : "orchestra.atlas.activity.empty")}
                    description={language.t(activeFilters() ? "orchestra.atlas.knowledge.activityEmptyHint" : "orchestra.atlas.knowledge.activityUnfilteredEmptyHint")}
                    icon="history"
                    action={<Show when={activeFilters()}><Btn label={language.t("orchestra.atlas.knowledge.clearActivityFilters")} onClick={clearFilters} /></Show>}
                  />
                }
              >
                {(event) => {
                  const text = () => eventText(event)
                  return (
                    <article class="atk-event" data-kind={event.kind} data-outcome={event.ok ? "confirmed" : "refused"}>
                      <span class="atk-event-mark">
                        <Icon
                          name={
                            event.kind === "hold"
                              ? "lock"
                              : event.kind === "memory"
                                ? "memory"
                                : event.kind === "resume"
                                  ? "play"
                                  : "eye"
                          }
                        />
                      </span>
                      <div class="atk-event-copy">
                        <header>
                          <h3>{language.t(text().key, text().params)}</h3>
                          <ActivityTime value={event.at} />
                        </header>
                        <Show when={event.reason || event.refusal}>
                          <p class="atk-event-reason" dir="auto">{event.reason || event.refusal}</p>
                        </Show>
                        <Show when={event.unit || event.target}>
                          <dl class="atk-event-context">
                            <div>
                              <dt>{language.t("orchestra.atlas.activity.recordedScope")}</dt>
                              <dd><code dir="ltr">{event.target || event.unit}</code></dd>
                            </div>
                          </dl>
                        </Show>
                        <Show when={event.ref}>
                          <details class="atk-event-evidence">
                            <summary>
                              {language.t("orchestra.atlas.knowledge.receipt")}
                              <Icon name="chev" />
                            </summary>
                            <code dir="ltr">{event.ref}</code>
                            <Show when={event.outcome}>
                              <p dir="auto">{event.outcome}</p>
                            </Show>
                          </details>
                        </Show>
                      </div>
                    </article>
                  )
                }}
              </For>
            </div>
            <Show when={events().length > page.count}>
              <footer class="atk-collection-foot">
                <span>
                  {language.t("orchestra.atlas.knowledge.showing", { shown: page.count, total: events().length })}
                </span>
                <Btn
                  label={language.t("orchestra.atlas.knowledge.more")}
                  onClick={() => setPage("count", page.count + 40)}
                />
              </footer>
            </Show>
          </section>
        </Show>
      </Show>
      <Show when={(filter() === "all" || filter() === "memory") && !session()}>
        <AtlasNativeHistory
          model={props.model}
          member={member()}
          task={task()}
          onClearFilters={activeFilters() ? clearFilters : undefined}
          onOpenTask={(id, taskId, eventId) =>
            atlas.go(
              investigationHref(
                props.route,
                "memory",
                { ...memoryResumePatch(props.route, { member: id, taskId, eventId }, props.preparation), checkpoint: eventId },
                id + "/task/" + taskId,
              ),
            )
          }
        />
      </Show>
      <Show when={(filter() === "all" || filter() === "code") && !member() && !task() && !session()}>
        <section class="atk-code-history">
          <div class="atk-section-title">
            <h2>{language.t("orchestra.atlas.knowledge.codeChanges")}</h2>
            <span>{code().length}</span>
          </div>
          <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.codeChangesNote")}</p>
          <div class="atk-collection">
            <For
              each={code()}
              fallback={<KnowledgeEmpty title={language.t("orchestra.atlas.knowledge.noCodeChanges")} icon="commit" />}
            >
              {(change) => (
                <button
                  type="button"
                  class="atk-task-row"
                  onClick={() =>
                    atlas.go(investigationHref(props.route, "review", { tab: "changed", commit: change.sha }))
                  }
                >
                  <span class="atk-fact-mark">
                    <Icon name="commit" />
                  </span>
                  <span>
                    <strong dir="auto" title={change.subject || change.sha}>{change.subject || change.sha}</strong>
                    <code dir="ltr">{change.sha}</code>
                    <small>
                      {language.plural("orchestra.atlas.activity.code", change.facts.length, {
                        sha: change.sha,
                        n: change.facts.length,
                      })}
                    </small>
                  </span>
                  <Icon name="arrow" />
                </button>
              )}
            </For>
          </div>
        </section>
      </Show>
    </section>
  )
}
