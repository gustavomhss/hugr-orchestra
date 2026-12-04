import { createEffect, createMemo, For, Match, on, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { agentKey } from "@/context/agent-identity"
import { useLanguage } from "@/context/language"
import { useSync } from "@/context/sync"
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
export function AtlasMemoryWorkspace(
  props: AtlasViewProps &
    Pick<AtlasKnowledgeViewProps, "onOpenSource"> & { onResume?: (selection: AtlasResumeSelection) => void },
) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sync = useSync()
  const memberName = (id: AtlasMemberId) =>
    sync().data.agent.find((agent) => agentKey(agent) === id)?.name ?? seatName(id)
  const [view, setView] = createStore({ search: "", error: "" })
  const elements: { page?: HTMLElement; title?: HTMLHeadingElement; history?: HTMLDetailsElement } = {}
  const parts = () => props.route.param.split("/")
  const requestedMember = () => MEMBERS.find((id) => id === parts()[0])
  const unknownMember = () => !!parts()[0] && !requestedMember()
  // Route changes within one member must not reset that member's task search.
  const member = createMemo(() => requestedMember() ?? "backend")
  const taskId = () => (parts()[1] === "task" ? parts().slice(2).join("/") : "")
  const memory = () => props.model.memory[member()]
  const memoryRead = () => props.model.R.readManifest?.memory
  const readUnavailable = () => !memoryRead() || memoryRead()?.unreadable
  const emptyMemoryTitle = () =>
    readUnavailable() ? "orchestra.atlas.knowledge.memoryReadUnknown" : "orchestra.atlas.knowledge.memoryUnbound"
  const showingTasks = () => !!taskId() || props.route.query.memoryTab === "tasks"
  createEffect(on(member, () => setView({ search: "", error: "" }), { defer: true }))
  const tasks = createMemo(() => taskLog(memory()).toReversed())
  const task = () => tasks().find((entry) => entry.taskId === taskId())
  const selected = () => selectedCheckpoint(task()?.records ?? [], props.route.query.checkpoint)
  const filtered = createMemo(() => {
    const query = view.search.trim().toLocaleLowerCase()
    return tasks().flatMap((entry) => {
      const byTask = !query || entry.taskId.toLocaleLowerCase().includes(query)
      const match = byTask
        ? undefined
        : entry.records
            .toReversed()
            .flatMap((record) => {
              const text = [
                record.stoppedAt,
                record.lesson,
                ...record.attempted,
                ...record.failedWith,
                record.eventId,
              ].find((value) => value?.toLocaleLowerCase().includes(query))
              return text ? [{ record, text }] : []
            })[0]
      if (!byTask && !match) return []
      return [
        {
          ...entry,
          match,
          // Legacy or ambiguous records remain searchable, but must not open a different checkpoint.
          selectable: !match || selectedCheckpoint(entry.records, match.record.eventId).record === match.record,
        },
      ]
    })
  })
  const rules = () => props.model.header(member()).injected
  const proposals = () =>
    atlas.controller.state.review?.memoryProposals.filter((proposal) => proposal.member === member()) ?? []
  const busy = () => atlas.controller.state.pending.includes("memoryDecide")
  // A resume belongs to one memory origin. Leave retained host drafts and receipts
  // intact, but remove their URL binding when the user chooses a different origin.
  const resetResume = () =>
    props.route.query.hostKind === "resume"
      ? {
          prepare: undefined,
          preparedRead: undefined,
          preparationOpen: undefined,
          hostKind: undefined,
          hostOperation: undefined,
          resumeMode: undefined,
          resumeMember: undefined,
          resumeTask: undefined,
          resumeEvent: undefined,
          resumeSession: undefined,
        }
      : {}
  const choose = (next: AtlasMemberId, tab: "project" | "tasks", id?: string, checkpoint?: string) =>
    atlas.go(
      investigationHref(
        props.route,
        "memory",
        {
          ...(unknownMember() || next !== member() || (id ?? "") !== taskId() ? resetResume() : {}),
          checkpoint,
          memoryTab: tab === "tasks" && !id ? "tasks" : undefined,
        },
        id ? `${next}/task/${id}` : next,
      ),
    )
  const focusRecord = () => queueMicrotask(() => elements.title?.focus())
  const backToTasks = () => {
    const id = taskId()
    choose(member(), "tasks")
    queueMicrotask(() =>
      elements.page?.querySelector<HTMLButtonElement>(`[data-memory-task="${CSS.escape(id)}"]`)?.focus(),
    )
  }
  const discard = async (proposalId: string) => {
    if (busy()) return
    setView("error", "")
    const owner = member()
    const result = await atlas.controller.memoryDecide({ proposalId, verdict: "discarded" })
    if (member() !== owner) return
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
    <section class="atlas-v2 atk-page" data-atlas-v2="memory-workspace" ref={(element) => (elements.page = element)}>
      <KnowledgeHeader
        title={language.t("orchestra.atlas.knowledge.memoryTitle")}
        description={language.t("orchestra.atlas.memory.agent.description")}
      />
      <nav class="atk-members" aria-label={language.t("orchestra.atlas.knowledge.memoryMember")}>
        <For each={MEMBERS}>
          {(id) => (
            <button
              type="button"
              data-memory-seat={id}
              aria-pressed={!unknownMember() && member() === id}
              onClick={() => {
                if (unknownMember() || member() !== id) choose(id, showingTasks() ? "tasks" : "project")
              }}
            >
              <span class="atk-member-avatar" aria-hidden="true">
                {memberName(id).slice(0, 1)}
              </span>
              <strong>{memberName(id)}</strong>
            </button>
          )}
        </For>
      </nav>
      <Show
        when={!unknownMember()}
        fallback={<KnowledgeEmpty title={language.t("orchestra.atlas.memory.agent.unavailable")} icon="memory" />}
      >
        <div class="atk-tabs" role="group" aria-label={language.t("orchestra.atlas.knowledge.memoryTitle")}>
          <button type="button" aria-pressed={!showingTasks()} onClick={() => choose(member(), "project")}>
            {language.t("orchestra.atlas.memory.project.title")}
          </button>
          <button type="button" aria-pressed={showingTasks()} onClick={() => choose(member(), "tasks")}>
            {language.t("orchestra.atlas.memory.task.section")}
          </button>
        </div>
        <Show when={view.error}>
          <p class="atk-error" role="alert">
            {view.error}
          </p>
        </Show>
        <Switch>
          <Match when={taskId()}>
            <button type="button" class="atv-back-link" onClick={backToTasks}>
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
                  <details class="atk-checkpoint-history" ref={(element) => (elements.history = element)}>
                    <summary>
                      <span>{language.t("orchestra.atlas.memory.task.history.title")}</span>
                      <span>
                        {language.t("orchestra.atlas.knowledge.checkpointCount", { count: entry().records.length })}
                      </span>
                      <Icon name="chev" />
                    </summary>
                    <div class="atk-checkpoint-list">
                      <For each={entry().records.toReversed()}>
                        {(record, index) => (
                          <button
                            type="button"
                            data-memory-checkpoint={memoryCheckpointKey(record)}
                            aria-pressed={selected().record === record}
                            classList={{ "is-selected": selected().record === record }}
                            disabled={!memoryCheckpointKey(record)}
                            onClick={() => {
                              atlas.setQuery({
                                ...(selected().record !== record ? resetResume() : {}),
                                checkpoint: memoryCheckpointKey(record),
                              })
                              if (elements.history) elements.history.open = false
                              focusRecord()
                            }}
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
                    </div>
                  </details>
                  <article
                    class="atk-memory-record"
                    aria-label={entry().taskId}
                    data-checkpoint-event={selected().record?.eventId}
                  >
                    <header>
                      <span class="atv-eyebrow">{memberName(member())}</span>
                      <h2 id="atk-memory-task-title" tabIndex={-1} ref={(element) => (elements.title = element)}>
                        {entry().taskId}
                      </h2>
                      <Show when={selected().record}>
                        {(record) => (
                          <span class="atk-checkpoint-selection">
                            {language.t(
                              record() === entry().latest
                                ? "orchestra.atlas.knowledge.latestCheckpoint"
                                : "orchestra.atlas.knowledge.checkpoint",
                            )}
                          </span>
                        )}
                      </Show>
                    </header>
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
                          <dl class="atk-record-fold">
                            <div>
                              <dt>{language.t("orchestra.atlas.memory.fold.stopped")}</dt>
                              <dd>
                                <p data-memory-stopped>{record().stoppedAt || "—"}</p>
                                <p class="atk-checkpoint-note">{language.t("orchestra.atlas.knowledge.checkpointNote")}</p>
                              </dd>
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
                              <dt>{language.t("orchestra.atlas.knowledge.memoryOriginAgent")}</dt>
                              <dd data-memory-origin-field="member">
                                {memberName(member())} (<code>{member()}</code>)
                              </dd>
                              <dt>{language.t("orchestra.atlas.knowledge.memoryOriginTask")}</dt>
                              <dd data-memory-origin-field="task">
                                <code>{entry().taskId}</code>
                              </dd>
                              <dt>{language.t("orchestra.atlas.knowledge.checkpointIdentity")}</dt>
                              <dd data-memory-origin-field="event">
                                <code>{record().eventId || language.t("orchestra.atlas.workspace.unknown")}</code>
                              </dd>
                              <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                              <dd data-memory-origin-field="manifest">
                                <code>
                                  {props.model.R.readManifest?.manifestId ||
                                    language.t("orchestra.atlas.workspace.unknown")}
                                </code>
                              </dd>
                              <dt>{language.t("orchestra.atlas.knowledge.memoryReadDigest")}</dt>
                              <dd data-memory-origin-field="digest">
                                <code>{memoryRead()?.digest || language.t("orchestra.atlas.workspace.unknown")}</code>
                              </dd>
                              <dt>{language.t("orchestra.atlas.memory.task.tech.ref")}</dt>
                              <dd data-memory-origin-field="reference">
                                <code>{record().ref || "—"}</code>
                              </dd>
                              <dt>{language.t("orchestra.atlas.knowledge.memoryCollection")}</dt>
                              <dd data-memory-origin-field="locator">
                                <code>{record().source || "—"}</code>
                              </dd>
                            </dl>
                            <p class="atk-footnote">{language.t("orchestra.atlas.knowledge.memoryCollectionNote")}</p>
                          </details>
                          <section class="atk-resume">
                            <h3>{language.t("orchestra.atlas.knowledge.resumeTitle")}</h3>
                            <p>{language.t("orchestra.atlas.knowledge.resumeNote")}</p>
                            <div class="atk-actions">
                              <Btn
                                primary
                                label={language.t("orchestra.atlas.knowledge.resumeOrigin")}
                                icon="play"
                                disabled={!props.onResume || !memory().bound || !record().eventId}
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
                                disabled={!props.onResume || !memory().bound}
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
                            <Show when={!props.onResume || !memory().bound}>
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
          <Match when={showingTasks()}>
            <section class="atk-memory-tasks">
              <div class="atk-section-title">
                <h2>{language.t("orchestra.atlas.memory.task.section")}</h2>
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
                      title={language.t(
                        view.search.trim()
                          ? "orchestra.atlas.explore.nothing"
                          : memory().bound && !readUnavailable()
                            ? "orchestra.atlas.knowledge.noCheckpoints"
                            : emptyMemoryTitle(),
                      )}
                      description={
                        view.search.trim() ? undefined : language.t("orchestra.atlas.knowledge.noCheckpointsHint")
                      }
                      icon="history"
                    />
                  }
                >
                  {(entry) => (
                    <button
                      type="button"
                      class="atk-task-row"
                      data-memory-task={entry.taskId}
                      disabled={!entry.selectable}
                      onClick={() => {
                        choose(member(), "tasks", entry.taskId, entry.match?.record.eventId)
                        focusRecord()
                      }}
                    >
                      <span class="atk-fact-mark">
                        <Icon name="history" />
                      </span>
                      <span>
                        <strong>{entry.taskId}</strong>
                        <p>
                          {entry.match?.text || entry.latest.stoppedAt || language.t("orchestra.atlas.workspace.unknown")}
                        </p>
                        <small>
                          {language.t("orchestra.atlas.knowledge.checkpointCount", { count: entry.records.length })}
                        </small>
                        <Show when={!entry.selectable}>
                          <small>
                            {language.t(
                              entry.match?.record.eventId
                                ? "orchestra.atlas.knowledge.checkpointAmbiguous"
                                : "orchestra.atlas.knowledge.checkpointIdentityMissing",
                            )}
                          </small>
                        </Show>
                      </span>
                      <Icon name="arrow" />
                    </button>
                  )}
                </For>
              </div>
            </section>
          </Match>
          <Match when={!showingTasks()}>
            <section class="atk-project-memory">
              <div class="atk-section-title">
                <h2>{language.t("orchestra.atlas.memory.tab.indexed")}</h2>
                <span>{rules().length}</span>
              </div>
              <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.rulesDescription")}</p>
              <For
                each={rules()}
                fallback={
                  <p class="atk-inline-empty">
                    {language.t(
                      memory().bound && !readUnavailable()
                        ? "orchestra.atlas.memory.indexed.empty"
                        : emptyMemoryTitle(),
                    )}
                  </p>
                }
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
                          disabled={busy() || !memory().bound || !props.model.writable()}
                          onClick={() => void discard(proposal.id)}
                        />
                        <Btn
                          label={language.t("orchestra.atlas.memory.index")}
                          disabled={busy() || !memory().bound || !props.model.writable()}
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
              <AtlasMemoryPullRequests records={memory().prs} />
            </section>
          </Match>
        </Switch>
      </Show>
    </section>
  )
}
