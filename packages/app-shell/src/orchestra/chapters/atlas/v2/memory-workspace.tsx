import { createEffect, createMemo, createUniqueId, For, Match, on, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import type { AtlasHostPrepareInput } from "@orchestra/schema/atlas-host"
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
import { AtlasIdentityValue, AtlasPathSummary } from "./exploration-identity"
import { investigationHref, memoryResumePatch } from "./state"
import { memoryCheckpointKey, selectedCheckpoint } from "./knowledge-data"
import { KnowledgeEmpty, KnowledgeHeader, RecordedContentNote, type AtlasKnowledgeViewProps } from "./knowledge-primitives"

export type AtlasResumeSelection = {
  member: AtlasMemberId
  taskId: string
  record?: AtlasMemoryTask
  mode: "origin-bound" | "current-memory"
}

const MEMBERS: readonly AtlasMemberId[] = ["backend", "jimmy", "archie", "maestro"]
export function AtlasMemoryWorkspace(
  props: AtlasViewProps &
    Pick<AtlasKnowledgeViewProps, "onOpenSource"> & {
      preparation?: AtlasHostPrepareInput
      onResume?: (selection: AtlasResumeSelection) => void
    },
) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sync = useSync()
  const memberName = (id: AtlasMemberId) =>
    sync().data.agent.find((agent) => agentKey(agent) === id)?.name ?? seatName(id)
  const membersId = createUniqueId()
  const [view, setView] = createStore({ error: "", agentsOpen: false })
  const search = () => props.route.query.memorySearch ?? ""
  const elements: {
    page?: HTMLElement
    title?: HTMLHeadingElement
    history?: HTMLDetailsElement
    search?: HTMLInputElement
    projectTab?: HTMLButtonElement
    memberToggle?: HTMLButtonElement
  } = {}
  const parts = () => props.route.param.split("/")
  const requestedMember = () => MEMBERS.find((id) => id === parts()[0])
  const unknownMember = () => !!parts()[0] && !requestedMember()
  const member = createMemo(() => requestedMember() ?? "backend")
  const taskId = () => (parts()[1] === "task" ? parts().slice(2).join("/") : "")
  const memory = () => props.model.memory[member()]
  const memoryRead = () => props.model.R.readManifest?.memory
  const readUnavailable = () => !memoryRead() || memoryRead()?.unreadable
  const emptyMemoryTitle = () =>
    readUnavailable() ? "orchestra.atlas.knowledge.memoryReadUnknown" : "orchestra.atlas.knowledge.memoryUnbound"
  const showingTasks = () => !!taskId() || props.route.query.memoryTab === "tasks"
  createEffect(on(member, () => setView("error", ""), { defer: true }))
  const tasks = createMemo(() => taskLog(memory()).toReversed())
  const task = () => tasks().find((entry) => entry.taskId === taskId())
  const selected = () => selectedCheckpoint(task()?.records ?? [], props.route.query.checkpoint)
  const filtered = createMemo(() => {
    const query = search().trim().toLocaleLowerCase()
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
  const choose = (next: AtlasMemberId, tab: "project" | "tasks", id?: string, checkpoint?: string) => {
    // The same task row can open a different checkpoint: its latest record or a new search match.
    const changed =
      unknownMember() ||
      next !== member() ||
      (id ?? "") !== taskId() ||
      (!!id && selectedCheckpoint(task()?.records ?? [], checkpoint).record !== selected().record)
    atlas.go(
      investigationHref(
        props.route,
        "memory",
        {
          ...(changed ? memoryResumePatch(props.route, undefined, props.preparation) : {}),
          checkpoint,
          memoryTab: tab === "tasks" && !id ? "tasks" : undefined,
          memorySearch: !unknownMember() && next === member() ? search() : undefined,
        },
        id ? `${next}/task/${id}` : next,
      ),
    )
  }
  const focusRecord = () => queueMicrotask(() => elements.title?.focus())
  const backToTasks = () => {
    const id = taskId()
    choose(member(), "tasks")
    queueMicrotask(() => {
      const row = elements.page?.querySelector<HTMLButtonElement>(`[data-memory-task="${CSS.escape(id)}"]`)
      const target = row && !row.disabled ? row : elements.search
      target?.focus()
    })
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
    <section class="atlas-v2 atk-page" data-atlas-v2="memory-workspace" data-memory-selected={!!taskId()} ref={(element) => (elements.page = element)}>
      <KnowledgeHeader
        title={language.t("orchestra.atlas.knowledge.memoryTitle")}
        description={taskId() ? undefined : language.t("orchestra.atlas.memory.agent.description")}
        actions={
          <Btn
            icon="history"
            label={language.t("orchestra.atlas.knowledge.openActivity")}
            onClick={() => atlas.go(investigationHref(props.route, "activity", {
              show: "all", activityMember: undefined, activityTask: undefined, activitySession: undefined,
            }))}
          />
        }
      />
      <div class="atk-memory-surface">
        <div class="atk-memory-controls">
          <div
            class="atk-memory-agents"
            data-expanded={view.agentsOpen || undefined}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !view.agentsOpen) return
              event.preventDefault()
              event.stopPropagation()
              setView("agentsOpen", false)
              elements.memberToggle?.focus()
            }}
          >
            <button
              type="button"
              class="atk-memory-agent-toggle"
              data-atlas-memory-agent-toggle
              ref={(element) => (elements.memberToggle = element)}
              aria-expanded={view.agentsOpen}
              aria-controls={membersId}
              aria-label={language.t("orchestra.atlas.memory.agent.changeLabel", {
                name: unknownMember() ? parts()[0] : memberName(member()),
              })}
              onClick={() => setView("agentsOpen", !view.agentsOpen)}
            >
              <span class="atk-member-avatar" aria-hidden="true">
                {(unknownMember() ? parts()[0] : memberName(member())).slice(0, 1)}
              </span>
              <span class="atk-memory-agent-current">
                <span class="atk-memory-context-label">{language.t("orchestra.atlas.memory.agent.label")}</span>
                <strong>{unknownMember() ? parts()[0] : memberName(member())}</strong>
              </span>
              <span class="atk-memory-agent-change">{language.t("orchestra.atlas.memory.agent.change")}</span>
              <Icon name="chev" />
            </button>
            <span class="atk-memory-context-label">{language.t("orchestra.atlas.memory.agent.label")}</span>
            <nav class="atk-members" id={membersId} aria-label={language.t("orchestra.atlas.knowledge.memoryMember")}>
              <For each={MEMBERS}>
                {(id) => (
                  <button
                    type="button"
                    data-memory-seat={id}
                    aria-pressed={!unknownMember() && member() === id}
                    onClick={() => {
                      setView("agentsOpen", false)
                      if (elements.memberToggle?.getClientRects().length) elements.memberToggle.focus()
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
          </div>
          <Show when={!unknownMember()}>
            <div class="atk-tabs" role="group" aria-label={language.t("orchestra.atlas.knowledge.memoryTitle")}>
              <button
                type="button"
                ref={(element) => (elements.projectTab = element)}
                aria-pressed={!showingTasks()}
                onClick={() => choose(member(), "project")}
              >
                {language.t("orchestra.atlas.memory.project.title")}
              </button>
              <button type="button" aria-pressed={showingTasks()} onClick={() => choose(member(), "tasks")}>
                {language.t("orchestra.atlas.memory.task.section")}
              </button>
            </div>
          </Show>
        </div>
        <Show
          when={!unknownMember()}
          fallback={<KnowledgeEmpty title={language.t("orchestra.atlas.memory.agent.unavailable")} icon="memory" />}
        >
          <Show when={view.error}>
            <p class="atk-error" role="alert" dir="auto">
              {view.error}
            </p>
          </Show>
          <Switch>
            <Match when={showingTasks()}>
              <div class="atk-memory-browser" data-has-selection={!!taskId()} data-has-tasks={tasks().length > 0}>
                <section class="atk-memory-tasks">
                  <div class="atk-section-title">
                    <h2>{language.t("orchestra.atlas.memory.task.section")}</h2>
                    <span>{language.plural("orchestra.atlas.memory.log.tasks", filtered().length, { n: filtered().length })}</span>
                  </div>
                  <label class="atk-search">
                    <Icon name="search" />
                    <input
                      type="search"
                      dir="auto"
                      ref={(element) => (elements.search = element)}
                      value={search()}
                      onInput={(event) => atlas.setQuery({ memorySearch: event.currentTarget.value }, true)}
                      placeholder={language.t("orchestra.atlas.knowledge.searchMemory")}
                      aria-label={language.t("orchestra.atlas.knowledge.searchMemory")}
                    />
                  </label>
                  <Show when={search().trim() && filtered().length > 0}>
                    <div class="atk-memory-search-actions">
                      <Btn
                        label={language.t("orchestra.atlas.memory.tasks.search.clear")}
                        onClick={() => {
                          atlas.setQuery({ memorySearch: undefined }, true)
                          queueMicrotask(() => elements.search?.focus())
                        }}
                      />
                    </div>
                  </Show>
                  <div class="atk-collection">
                    <For
                      each={filtered()}
                      fallback={
                        <KnowledgeEmpty
                          title={language.t(
                            search().trim()
                              ? "orchestra.atlas.explore.nothing"
                              : memory().bound && !readUnavailable()
                                ? "orchestra.atlas.memory.tasks.empty.title"
                                : emptyMemoryTitle(),
                            { name: memberName(member()) },
                          )}
                          description={language.t(
                            search().trim()
                              ? "orchestra.atlas.memory.tasks.search.empty"
                              : memory().bound && !readUnavailable()
                                ? "orchestra.atlas.memory.tasks.empty.body"
                                : "orchestra.atlas.memory.tasks.unavailable.body",
                            { name: memberName(member()) },
                          )}
                          icon="history"
                          action={
                            <Btn
                              label={language.t(
                                search().trim()
                                  ? "orchestra.atlas.memory.tasks.search.clear"
                                  : "orchestra.atlas.memory.project.open",
                              )}
                              onClick={() => {
                                if (!search().trim()) {
                                  choose(member(), "project")
                                  return queueMicrotask(() => elements.projectTab?.focus())
                                }
                                atlas.setQuery({ memorySearch: undefined }, true)
                                queueMicrotask(() => elements.search?.focus())
                              }}
                            />
                          }
                        />
                      }
                    >
                      {(entry) => (
                        <button
                          type="button"
                          class="atk-task-row"
                          data-memory-task={entry.taskId}
                          aria-current={taskId() === entry.taskId ? "page" : undefined}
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
                            <strong dir="ltr" title={entry.taskId}>{entry.taskId}</strong>
                            <p dir="auto">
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
                <Show
                  when={taskId()}
                  fallback={
                    <div class="atk-memory-placeholder">
                      <KnowledgeEmpty
                        title={language.t("orchestra.atlas.memory.task.choose")}
                        description={language.t("orchestra.atlas.memory.task.choose.body")}
                        icon="memory"
                      />
                    </div>
                  }
                >
                  <div class="atk-memory-detail">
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
                        <article
                          class="atk-memory-record"
                          aria-label={entry().taskId}
                          data-checkpoint-event={selected().record?.eventId}
                        >
                          <header>
                            <span class="atv-eyebrow">{memberName(member())}</span>
                            <h2 id="atk-memory-task-title" tabIndex={-1} ref={(element) => (elements.title = element)}>
                              <bdi dir="ltr">{entry().taskId}</bdi>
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
                                          ...(selected().record !== record ? memoryResumePatch(props.route, undefined, props.preparation) : {}),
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
                                      <code dir="auto" title={record.ref || undefined}>{record.ref || language.t("orchestra.atlas.knowledge.referenceMissing")}</code>
                                    </button>
                                  )}
                                </For>
                              </div>
                            </details>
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
                                <dl class="atk-memory-summary">
                                  <div>
                                    <dt>{language.t("orchestra.atlas.memory.fold.stopped")}</dt>
                                    <dd>
                                      <p data-memory-stopped dir="auto">{record().stoppedAt || "—"}</p>
                                      <p class="atk-checkpoint-note">{language.t("orchestra.atlas.knowledge.checkpointNote")}</p>
                                    </dd>
                                  </div>
                                </dl>
                                <section class="atk-resume">
                                  <h3>{language.t("orchestra.atlas.knowledge.resumeTitle")}</h3>
                                  <p>{language.t("orchestra.atlas.knowledge.resumeNote")}</p>
                                  <div class="atk-actions">
                                    <Btn
                                      primary
                                      label={language.t("orchestra.atlas.knowledge.resumeOrigin")}
                                      icon="eye"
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
                                <RecordedContentNote content={{
                                  text: [record().stoppedAt, ...record().attempted, ...record().failedWith, record().lesson]
                                    .filter(Boolean).join("\n\n"),
                                  origin: {
                                    id: record().eventId || record().ref || entry().taskId,
                                    label: entry().taskId,
                                    manifestId: props.model.R.readManifest?.manifestId,
                                  },
                                }} />
                                <dl class="atk-record-fold">
                                  <div>
                                    <dt>{language.t("orchestra.atlas.memory.fold.tried")}</dt>
                                    <dd>
                                      <For each={record().attempted} fallback="—">
                                        {(line) => <p dir="auto">{line}</p>}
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
                                        {(line) => <p dir="auto">{line}</p>}
                                      </For>
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>{language.t("orchestra.atlas.memory.fold.lesson")}</dt>
                                    <dd dir="auto">{record().lesson || "—"}</dd>
                                  </div>
                                </dl>
                                <div class="atk-actions">
                                  <Btn
                                    icon="history"
                                    label={language.t("orchestra.atlas.knowledge.relatedActivity")}
                                    onClick={() => atlas.go(investigationHref(props.route, "activity", {
                                      show: "memory", activityMember: member(), activityTask: entry().taskId,
                                      activitySession: undefined,
                                    }))}
                                  />
                                </div>
                                <details class="atk-record-origin">
                                  <summary>
                                    {language.t("orchestra.atlas.knowledge.origin")}
                                    <Icon name="chev" />
                                  </summary>
                                  <dl class="atw-source-data">
                                    <dt>{language.t("orchestra.atlas.knowledge.memoryOriginAgent")}</dt>
                                    <dd data-memory-origin-field="member">
                                      <span>{memberName(member())}</span>
                                      <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.memoryOriginAgent")} value={member()} />
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.knowledge.memoryOriginTask")}</dt>
                                    <dd data-memory-origin-field="task">
                                      <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.memoryOriginTask")} value={entry().taskId} />
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.knowledge.checkpointIdentity")}</dt>
                                    <dd data-memory-origin-field="event">
                                      <Show when={record().eventId} fallback={language.t("orchestra.atlas.workspace.unknown")}>
                                        {(id) => <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.checkpointIdentity")} value={id()} />}
                                      </Show>
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                                    <dd data-memory-origin-field="manifest">
                                      <Show when={props.model.R.readManifest?.manifestId} fallback={language.t("orchestra.atlas.workspace.unknown")}>
                                        {(id) => <AtlasIdentityValue label={language.t("orchestra.atlas.v2.read.manifest")} value={id()} />}
                                      </Show>
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.knowledge.memoryReadDigest")}</dt>
                                    <dd data-memory-origin-field="digest">
                                      <Show when={memoryRead()?.digest} fallback={language.t("orchestra.atlas.workspace.unknown")}>
                                        {(digest) => <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.memoryReadDigest")} value={digest()} />}
                                      </Show>
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.memory.task.tech.ref")}</dt>
                                    <dd data-memory-origin-field="reference">
                                      <Show when={record().ref} fallback="—">
                                        {(reference) => <>
                                          <AtlasPathSummary value={reference()} />
                                          <details class="atk-origin-identity">
                                            <summary>{language.t("orchestra.atlas.v2.identity.reference")}</summary>
                                            <AtlasIdentityValue label={language.t("orchestra.atlas.memory.task.tech.ref")} value={reference()} sourcePath />
                                          </details>
                                        </>}
                                      </Show>
                                    </dd>
                                    <dt>{language.t("orchestra.atlas.knowledge.memoryCollection")}</dt>
                                    <dd data-memory-origin-field="locator">
                                      <Show when={record().source} fallback="—">
                                        {(locator) => <>
                                          <AtlasPathSummary value={locator()} />
                                          <details class="atk-origin-identity">
                                            <summary>{language.t("orchestra.atlas.v2.identity.path")}</summary>
                                            <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.memoryCollection")} value={locator()} sourcePath />
                                          </details>
                                        </>}
                                      </Show>
                                    </dd>
                                  </dl>
                                  <p class="atk-footnote">{language.t("orchestra.atlas.knowledge.memoryCollectionNote")}</p>
                                </details>
                              </>
                            )}
                          </Show>
                        </article>
                      )}
                    </Show>
                  </div>
                </Show>
              </div>
            </Match>
            <Match when={!showingTasks()}>
              <section class="atk-project-memory">
                <section class="atk-project-rules">
                  <div class="atk-section-title">
                    <div>
                      <span class="atv-eyebrow">{memberName(member())}</span>
                      <h2>{language.t("orchestra.atlas.memory.project.rules")}</h2>
                    </div>
                    <span>{language.plural("orchestra.atlas.memory.rules", rules().length, { n: rules().length })}</span>
                  </div>
                  <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.rulesDescription")}</p>
                  <RecordedContentNote content={{
                    text: rules().map((rule) => rule.rule).join("\n\n"),
                    origin: {
                      id: memoryRead()?.digest || member(),
                      label: language.t("orchestra.atlas.memory.project.rules"),
                      manifestId: props.model.R.readManifest?.manifestId,
                    },
                  }} />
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
                        <p dir="auto">{rule.rule}</p>
                        <code dir="ltr" title={rule.scope}>{rule.scope}</code>
                        <Show when={rule.grounding}>
                          <small dir="auto">{rule.grounding}</small>
                        </Show>
                      </div>
                    )}
                  </For>
                </section>
                <Show when={proposals().length}>
                  <section class="atk-project-proposals">
                    <div class="atk-section-title">
                      <h3>{language.t("orchestra.atlas.memory.tab.proposals")}</h3>
                      <span>{proposals().length}</span>
                    </div>
                    <For each={proposals()}>
                      {(proposal) => (
                        <div class="atk-memory-rule is-proposal">
                          <p dir="auto">{proposal.rule}</p>
                          <code dir="ltr" title={proposal.scope}>{proposal.scope}</code>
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
                  </section>
                </Show>
                <AtlasMemoryOtherRules rules={props.model.header(member()).evicted} />
                <AtlasMemoryPullRequests records={memory().prs} />
              </section>
            </Match>
          </Switch>
        </Show>
      </div>
    </section>
  )
}
