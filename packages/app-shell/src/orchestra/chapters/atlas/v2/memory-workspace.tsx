import { createMemo, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { Option, Schema } from "effect"
import { useLanguage } from "@/context/language"
import { isAtlasEmpty } from "../atlas-api"
import { useAtlas } from "../atlas-context"
import type { AtlasMemberId, AtlasMemoryTask } from "../atlas-model"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { seatName } from "../kit/format"
import { openAtlasSheet } from "../sheets/state"
import type { AtlasViewProps } from "../views"
import { taskLog } from "../views/memory-data"
import { AtlasMemoryOtherRules, AtlasMemoryPullRequests } from "./memory-records"
import { investigationHref } from "./state"
import { memoryCheckpointKey, selectedCheckpoint } from "./knowledge-data"
import { KnowledgeEmpty, KnowledgeHeader, type AtlasKnowledgeViewProps } from "./knowledge-primitives"

export type AtlasResumeSelection = {
  member: AtlasMemberId
  taskId: string
  record?: AtlasMemoryTask
  mode: "origin-bound" | "current-memory"
}

const MEMBERS: readonly AtlasMemberId[] = ["backend", "jimmy", "archie", "maestro"]
const logbookEntry = Schema.decodeUnknownOption(
  Schema.Struct({
    prId: Schema.optional(Schema.String),
    shipped: Schema.optional(Schema.String),
    decisions: Schema.optional(Schema.String),
    tradeoffs: Schema.optional(Schema.String),
    risks: Schema.optional(Schema.String),
    openThreads: Schema.optional(Schema.String),
    links: Schema.optional(Schema.Array(Schema.String)),
  }),
)

export function AtlasMemoryWorkspace(
  props: AtlasViewProps & Pick<AtlasKnowledgeViewProps, "onOpenSource"> & { onResume?: (selection: AtlasResumeSelection) => void },
) {
  const atlas = useAtlas()
  const language = useLanguage()
  const formatDate = createMemo(() => new Intl.DateTimeFormat(language.intl(), { dateStyle: "medium", timeStyle: "short" }))
  const [view, setView] = createStore({ search: "", error: "" })
  const parts = () => props.route.param.split("/")
  const requestedMember = () => MEMBERS.find((id) => id === parts()[0])
  const member = () => requestedMember() ?? "backend"
  const taskId = () => (parts()[1] === "task" ? parts().slice(2).join("/") : "")
  const memory = () => props.model.memory[member()]
  const logbook = createMemo(() =>
    (props.model.R.memory.orch ?? []).filter((record) => record.kind === "logbook").toReversed().map((record) => ({
      record,
      entry: Option.getOrUndefined(logbookEntry(record.entry)),
    })),
  )
  const tasks = createMemo(() => taskLog(memory()).toReversed())
  const task = () => tasks().find((entry) => entry.taskId === taskId())
  const selected = () => selectedCheckpoint(task()?.records ?? [], props.route.query.checkpoint)
  const filtered = () =>
    tasks().filter((entry) =>
      [entry.taskId, entry.latest.stoppedAt, entry.latest.lesson]
        .join(" ")
        .toLocaleLowerCase()
        .includes(view.search.trim().toLocaleLowerCase()),
    )
  const rules = () => props.model.header(member()).injected
  const proposals = () =>
    atlas.controller.state.review?.memoryProposals.filter((proposal) => proposal.member === member()) ?? []
  const busy = () => atlas.controller.state.pending.includes("memoryDecide")
  const choose = (next: AtlasMemberId, id = "") =>
    atlas.go(investigationHref(props.route, "memory", { checkpoint: undefined }, next + (id ? "/task/" + id : "")))
  const discard = async (proposalId: string) => {
    if (busy()) return
    setView("error", "")
    const result = await atlas.controller.memoryDecide({ proposalId, verdict: "discarded" })
    if (!result || isAtlasEmpty(result)) {
      const error = atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed")
      console.error("Atlas memory proposal decision failed", error)
      return setView("error", error)
    }
    if (!result.ok)
      return setView(
        "error",
        language.t("orchestra.atlas.fact.refused", {
          reason: result.rejected ?? language.t("orchestra.atlas.workspace.unknown"),
        }),
      )
    atlas.toast(language.t("orchestra.atlas.memory.discarded"), "checkc")
  }
  return (
    <section class="atlas-v2 atk-page" data-atlas-v2="memory-workspace">
      <KnowledgeHeader
        title={language.t("orchestra.atlas.knowledge.memoryTitle")}
        description={language.t("orchestra.atlas.knowledge.memoryDescription")}
      />
      <div class="atk-tabs" role="group" aria-label={language.t("orchestra.atlas.knowledge.memoryTitle")}>
        <button
          type="button"
          aria-pressed={!requestedMember()}
          onClick={() => atlas.go(investigationHref(props.route, "memory", { checkpoint: undefined }))}
        >
          {language.t("orchestra.atlas.reading.project")}
        </button>
        <button type="button" aria-pressed={!!requestedMember()} onClick={() => choose(member())}>
          {language.t("orchestra.atlas.reading.agents")}
        </button>
      </div>
      <Show when={!requestedMember()}>
        <section class="atk-logbook" data-atlas-v2="project-logbook">
          <div class="atk-section-title">
            <h2>{language.t("orchestra.atlas.memory.projectLogbook")}</h2>
          </div>
          <For
            each={logbook()}
            fallback={<p class="atk-logbook-empty">{language.t("orchestra.atlas.knowledge.noNativeHistory")}</p>}
          >
            {({ record, entry }) => (
              <details class="atk-logbook-entry">
                <summary>
                  <span>
                    <strong>
                      {entry?.shipped || record.text ||
                        (entry?.prId
                          ? language.t("orchestra.atlas.reading.deliveryEntry", { id: entry.prId })
                          : language.t("orchestra.atlas.knowledge.historyLogbook"))}
                    </strong>
                    <Show when={(entry?.prId && (entry.shipped || record.text)) || record.at}>
                      <span class="atk-logbook-meta">
                        <Show when={entry?.shipped || record.text ? entry?.prId : undefined}>
                          {(id) => <span>{language.t("orchestra.atlas.reading.deliveryEntry", { id: id() })}</span>}
                        </Show>
                        <Show when={record.at}>
                          {(at) => {
                            const date = new Date(at())
                            return <time dateTime={at()}>{Number.isNaN(date.getTime()) ? at() : formatDate().format(date)}</time>
                          }}
                        </Show>
                      </span>
                    </Show>
                  </span>
                  <Icon name="chev" />
                </summary>
                <For each={[entry?.decisions, entry?.tradeoffs, entry?.risks, entry?.openThreads].filter(Boolean)}>
                  {(text) => <p>{text}</p>}
                </For>
                <Show when={record.eventId || (entry?.links ?? record.refs)?.length}>
                  <details class="atk-record-origin">
                    <summary>
                      {language.t("orchestra.atlas.knowledge.origin")}
                      <Icon name="chev" />
                    </summary>
                    <Show when={record.eventId}>{(eventId) => <code>{eventId()}</code>}</Show>
                    <For each={entry?.links ?? record.refs}>{(link) => <code>{link}</code>}</For>
                  </details>
                </Show>
              </details>
            )}
          </For>
        </section>
      </Show>
      <Show when={requestedMember()}>
        <nav class="atk-members" aria-label={language.t("orchestra.atlas.knowledge.memoryMember")}>
          <For each={MEMBERS}>
            {(id) => (
              <button type="button" aria-current={member() === id ? "page" : undefined} onClick={() => choose(id)}>
                <span class="atk-member-avatar">{seatName(id).slice(0, 1)}</span>
                <span>
                  <strong>{seatName(id)}</strong>
                  <small>
                    {language.t(
                      props.model.memory[id].bound
                        ? "orchestra.atlas.knowledge.memoryAvailable"
                        : "orchestra.atlas.knowledge.memoryUnbound",
                    )}
                  </small>
                </span>
                <span class="atk-member-count">{props.model.memory[id].tasks.length}</span>
              </button>
            )}
          </For>
        </nav>
        <Show
          when={memory().bound}
          fallback={
            <KnowledgeEmpty
              title={language.t("orchestra.atlas.knowledge.memoryUnbound")}
              description={language.t("orchestra.atlas.knowledge.noCheckpointsHint")}
              icon="memory"
            />
          }
        >
          <Show when={view.error}>
            <p class="atk-error" role="alert">
              {view.error}
            </p>
          </Show>
          <Switch>
            <Match when={taskId()}>
              <button type="button" class="atv-back-link" onClick={() => choose(member())}>
                <Icon name="back" />
                {language.t("orchestra.atlas.memory.task.back")}
              </button>
              <Show
                when={task()}
                fallback={
                  <KnowledgeEmpty
                    title={language.t("orchestra.atlas.memory.task.missing.title")}
                    description={language.t("orchestra.atlas.memory.task.missing.body")}
                  />
                }
              >
                {(entry) => (
                  <div class="atk-memory-detail">
                    <aside class="atk-checkpoint-list">
                      <h2>{language.t("orchestra.atlas.memory.task.history.title")}</h2>
                      <p>{language.t("orchestra.atlas.knowledge.checkpointCount", { count: entry().records.length })}</p>
                      <For each={entry().records.toReversed()}>
                        {(record, index) => (
                          <button
                            type="button"
                            classList={{ "is-selected": selected().record === record }}
                            disabled={!memoryCheckpointKey(record)}
                            onClick={() => atlas.setQuery({ checkpoint: memoryCheckpointKey(record) })}
                          >
                            <span>
                              <Icon name="history" />
                              <strong>
                                {language.t(
                                  index() === 0
                                    ? "orchestra.atlas.knowledge.latestCheckpoint"
                                    : "orchestra.atlas.knowledge.checkpoint",
                                )}
                              </strong>
                            </span>
                            <p>{record.stoppedAt || language.t("orchestra.atlas.workspace.unknown")}</p>
                            <code>{record.ref || language.t("orchestra.atlas.knowledge.referenceMissing")}</code>
                          </button>
                        )}
                      </For>
                    </aside>
                    <article class="atk-memory-record">
                      <Show
                        when={selected().record}
                        fallback={
                          <KnowledgeEmpty
                            title={language.t(
                              selected().ambiguous
                                ? "orchestra.atlas.knowledge.checkpointAmbiguous"
                                : "orchestra.atlas.knowledge.checkpointMissing",
                            )}
                            description={language.t("orchestra.atlas.knowledge.checkpointUnresolved")}
                            icon="warning"
                          />
                        }
                      >
                        {(record) => (
                          <>
                            <header>
                              <span class="atv-eyebrow">{seatName(member())}</span>
                              <h2>{entry().taskId}</h2>
                              <p>{language.t("orchestra.atlas.knowledge.checkpointNote")}</p>
                            </header>
                            <dl class="atk-record-fold">
                              <div>
                                <dt>{language.t("orchestra.atlas.memory.fold.stopped")}</dt>
                                <dd>{record().stoppedAt || "—"}</dd>
                              </div>
                              <div>
                                <dt>{language.t("orchestra.atlas.memory.fold.tried")}</dt>
                                <dd>
                                  <For each={record().attempted} fallback="—">
                                    {(line) => <p>{line}</p>}
                                  </For>
                                </dd>
                              </div>
                              <div>
                                <dt>{language.t("orchestra.atlas.memory.fold.failed")}</dt>
                                <dd>
                                  <For
                                    each={record().failedWith}
                                    fallback={
                                      <span class="atv-muted">{language.t("orchestra.atlas.memory.fold.nothing")}</span>
                                    }
                                  >
                                    {(line) => <p>{line}</p>}
                                  </For>
                                </dd>
                              </div>
                              <div>
                                <dt>{language.t("orchestra.atlas.memory.fold.lesson")}</dt>
                                <dd>{record().lesson || "—"}</dd>
                              </div>
                            </dl>
                            <details class="atk-record-origin">
                              <summary>
                                {language.t("orchestra.atlas.knowledge.origin")}
                                <Icon name="chev" />
                              </summary>
                              <dl class="atw-source-data">
                                <dt>{language.t("orchestra.atlas.knowledge.checkpointIdentity")}</dt>
                                <dd>
                                  <code>{record().eventId || language.t("orchestra.atlas.workspace.unknown")}</code>
                                </dd>
                                <dt>{language.t("orchestra.atlas.memory.task.tech.ref")}</dt>
                                <dd>
                                  <code>{record().ref || "—"}</code>
                                </dd>
                                <dt>{language.t("orchestra.atlas.memory.task.tech.source")}</dt>
                                <dd>
                                  <code>{record().source || "—"}</code>
                                </dd>
                              </dl>
                              <Show when={props.onOpenSource && record().source}>
                                <Btn
                                  label={language.t("orchestra.atlas.knowledge.openSource")}
                                  icon="code"
                                  onClick={() =>
                                    props.onOpenSource?.({
                                      id: record().ref || record().source,
                                      label: record().source,
                                      path: record().source,
                                      kind: "knowledge",
                                    })
                                  }
                                />
                              </Show>
                            </details>
                            <section class="atk-resume">
                              <h3>{language.t("orchestra.atlas.knowledge.resumeTitle")}</h3>
                              <p>{language.t("orchestra.atlas.knowledge.resumeNote")}</p>
                              <div class="atk-actions">
                                <Btn
                                  primary
                                  label={language.t("orchestra.atlas.knowledge.resumeOrigin")}
                                  icon="play"
                                  disabled={!props.onResume || !record().eventId}
                                  onClick={() =>
                                    props.onResume?.({
                                      member: member(),
                                      taskId: entry().taskId,
                                      record: record(),
                                      mode: "origin-bound",
                                    })
                                  }
                                />
                                <Btn
                                  label={language.t("orchestra.atlas.knowledge.resumeCurrent")}
                                  disabled={!props.onResume}
                                  onClick={() =>
                                    props.onResume?.({ member: member(), taskId: entry().taskId, mode: "current-memory" })
                                  }
                                />
                              </div>
                              <Show when={!record().eventId}>
                                <p class="atk-footnote">
                                  {language.t("orchestra.atlas.knowledge.checkpointIdentityMissing")}
                                </p>
                              </Show>
                              <Show when={!props.onResume}>
                                <p class="atk-footnote">{language.t("orchestra.atlas.knowledge.resumeUnavailable")}</p>
                              </Show>
                            </section>
                          </>
                        )}
                      </Show>
                    </article>
                  </div>
                )}
              </Show>
            </Match>
            <Match when={!taskId()}>
              <div class="atk-memory-overview">
                <section class="atk-memory-tasks">
                  <div class="atk-section-title">
                    <h2>{language.t("orchestra.atlas.memory.log.title")}</h2>
                    <span>{tasks().length}</span>
                  </div>
                  <label class="atk-search">
                    <Icon name="search" />
                    <input
                      type="search"
                      value={view.search}
                      onInput={(event) => setView("search", event.currentTarget.value)}
                      placeholder={language.t("orchestra.atlas.knowledge.searchMemory")}
                      aria-label={language.t("orchestra.atlas.knowledge.searchMemory")}
                    />
                  </label>
                  <div class="atk-collection">
                    <For
                      each={filtered()}
                      fallback={
                        <KnowledgeEmpty
                          title={language.t("orchestra.atlas.knowledge.noCheckpoints")}
                          description={language.t("orchestra.atlas.knowledge.noCheckpointsHint")}
                          icon="history"
                        />
                      }
                    >
                      {(entry) => (
                        <button type="button" class="atk-task-row" onClick={() => choose(member(), entry.taskId)}>
                          <span class="atk-fact-mark">
                            <Icon name="history" />
                          </span>
                          <span>
                            <strong>{entry.taskId}</strong>
                            <p>{entry.latest.stoppedAt || language.t("orchestra.atlas.workspace.unknown")}</p>
                            <small>
                              {language.t("orchestra.atlas.knowledge.checkpointCount", { count: entry.records.length })}
                            </small>
                          </span>
                          <Icon name="arrow" />
                        </button>
                      )}
                    </For>
                  </div>
                  <AtlasMemoryPullRequests records={memory().prs} />
                </section>
                <aside class="atk-project-memory">
                  <div class="atk-section-title">
                    <h2>{language.t("orchestra.atlas.memory.project.title")}</h2>
                    <span>{rules().length}</span>
                  </div>
                  <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.rulesDescription")}</p>
                  <For
                    each={rules()}
                    fallback={<p class="atk-inline-empty">{language.t("orchestra.atlas.memory.indexed.empty")}</p>}
                  >
                    {(rule) => (
                      <div class="atk-memory-rule">
                        <p>{rule.rule}</p>
                        <code>{rule.scope}</code>
                        <Show when={rule.grounding}>
                          <small>{rule.grounding}</small>
                        </Show>
                      </div>
                    )}
                  </For>
                  <Show when={proposals().length}>
                    <div class="atk-section-title">
                      <h3>{language.t("orchestra.atlas.memory.tab.proposals")}</h3>
                      <span>{proposals().length}</span>
                    </div>
                    <For each={proposals()}>
                      {(proposal) => (
                        <div class="atk-memory-rule is-proposal">
                          <p>{proposal.rule}</p>
                          <code>{proposal.scope}</code>
                          <small>{language.t("orchestra.atlas.memory.proposal.by", { by: proposal.by })}</small>
                          <div class="atk-actions">
                            <Btn
                              label={language.t("orchestra.atlas.memory.discard")}
                              disabled={busy() || !props.model.writable()}
                              onClick={() => void discard(proposal.id)}
                            />
                            <Btn
                              label={language.t("orchestra.atlas.memory.index")}
                              disabled={busy() || !props.model.writable()}
                              onClick={() =>
                                openAtlasSheet({
                                  kind: "rule",
                                  member: member(),
                                  proposalId: proposal.id,
                                  rule: proposal.rule,
                                  scope: proposal.scope,
                                })
                              }
                            />
                          </div>
                        </div>
                      )}
                    </For>
                  </Show>
                  <AtlasMemoryOtherRules rules={props.model.header(member()).evicted} />
                </aside>
              </div>
            </Match>
          </Switch>
        </Show>
      </Show>
    </section>
  )
}
