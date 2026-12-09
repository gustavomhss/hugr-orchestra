import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Option, Schema } from "effect"
import { useLanguage } from "@/context/language"
import { agentKey } from "../../../../context/agent-identity"
import { useSync } from "../../../../context/sync"
import type { AtlasModel } from "../atlas-model"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { seatName } from "../kit/format"
import { memoryTaskId, nativeHistory } from "./knowledge-data"
import { KnowledgeEmpty, RecordedContentNote } from "./knowledge-primitives"
import { ActivityTime } from "./activity-time"

const deliveryEntry = Schema.decodeUnknownOption(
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

export function AtlasNativeHistory(props: {
  model: AtlasModel
  member?: string
  task?: string
  orientation?: boolean
  memory?: boolean
  onClearFilters?: () => void
  onOpenTask: (member: string, task: string, eventId: string) => void
}) {
  const language = useLanguage()
  const sync = useSync()
  const memberName = (id: string) => sync().data.agent.find((agent) => agentKey(agent) === id)?.name ?? seatName(id)
  const history = createMemo(() => nativeHistory(props.model, props.member, props.task))
  const [page, setPage] = createStore({ count: 40 })
  const kind = (value: string) =>
    language.t(
      value === "task"
        ? "orchestra.atlas.knowledge.historyTask"
        : value === "pr"
          ? "orchestra.atlas.knowledge.historyPr"
          : value === "project"
            ? "orchestra.atlas.knowledge.historyRule"
            : value === "logbook"
              ? "orchestra.atlas.knowledge.historyLogbook"
              : "orchestra.atlas.knowledge.historyRecord",
    )
  return (
    <section class="atk-native-history">
      <div class="atk-section-title">
        <h2>{language.t("orchestra.atlas.knowledge.nativeHistory")}</h2>
      </div>
      <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.nativeHistoryNote")}</p>
      <Show when={history().memory.length}><RecordedContentNote /></Show>
      <Show when={!history().available || history().rejected}>
        <p class="atk-notice" role="status">
          <Icon name="warning" />
          <span>
            {language.t(
              !history().available
                ? "orchestra.atlas.knowledge.memoryReadUnknown"
                : "orchestra.atlas.knowledge.memoryReadPartial",
              { count: history().rejected ?? 0 },
            )}
          </span>
        </p>
      </Show>
      <Show when={props.memory !== false}>
        <For
          each={history().memory}
          fallback={
            <KnowledgeEmpty
              title={language.t("orchestra.atlas.knowledge.noNativeHistory")}
              description={language.t("orchestra.atlas.knowledge.noNativeHistoryNote")}
              icon="memory"
              action={<Show when={props.onClearFilters}><Btn label={language.t("orchestra.atlas.knowledge.clearActivityFilters")} onClick={props.onClearFilters} /></Show>}
            />
          }
        >
          {(stream) => (
            <section class="atk-history-stream" data-memory-member={stream.member}>
              <div class="atk-section-title">
                <h3 dir="auto">
                  {stream.member === "orch"
                    ? language.t("orchestra.atlas.memory.projectLogbook")
                    : memberName(stream.member)}
                </h3>
                <span>{language.t("orchestra.atlas.knowledge.recordCount", { count: stream.records.length })}</span>
              </div>
              <div class="atk-timeline">
                <For each={stream.records.slice(0, page.count)}>
                  {(record) => {
                    const delivery =
                      record.kind === "logbook" ? Option.getOrUndefined(deliveryEntry(record.entry)) : undefined
                    return (
                      <article class="atk-event" data-native-event={record.eventId}>
                        <span class="atk-event-mark">
                          <Icon name={record.kind === "task" ? "history" : "memory"} />
                        </span>
                        <div class="atk-event-copy">
                          <header>
                            <h4>
                              {delivery?.prId
                                ? language.t("orchestra.atlas.reading.deliveryEntry", { id: delivery.prId })
                                : kind(record.kind)}
                            </h4>
                            <Show when={record.at}>{(at) => <ActivityTime value={at()} />}</Show>
                          </header>
                          <div class="atk-event-meta">
                            <Show when={delivery?.prId}><span>{kind(record.kind)}</span></Show>
                            <span>{language.t("orchestra.atlas.knowledge.sequence", { sequence: record.seq })}</span>
                          </div>
                          <Show
                            when={delivery}
                            fallback={<p class="atk-event-summary" dir="auto">{record.text || language.t("orchestra.atlas.knowledge.recordNoText")}</p>}
                          >
                            <dl class="atk-delivery-summary">
                              <For
                                each={([
                                  ["orchestra.atlas.activity.deliveryShipped", delivery?.shipped || record.text],
                                  ["orchestra.atlas.activity.deliveryDecisions", delivery?.decisions],
                                  ["orchestra.atlas.activity.deliveryTradeoffs", delivery?.tradeoffs],
                                  ["orchestra.atlas.activity.deliveryRisks", delivery?.risks],
                                  ["orchestra.atlas.activity.deliveryOpenThreads", delivery?.openThreads],
                                ] as const).filter(([, value]) => !!value)}
                                fallback={
                                  <div>
                                    <dt>{language.t("orchestra.atlas.activity.deliveryShipped")}</dt>
                                    <dd>{language.t("orchestra.atlas.knowledge.recordNoText")}</dd>
                                  </div>
                                }
                              >
                                {([label, value]) => (
                                  <div><dt>{language.t(label)}</dt><dd dir="auto">{value}</dd></div>
                                )}
                              </For>
                            </dl>
                          </Show>
                          <RecordedContentNote content={{
                            text: [delivery?.shipped || record.text, delivery?.decisions, delivery?.tradeoffs,
                              delivery?.risks, delivery?.openThreads].filter(Boolean).join("\n\n"),
                            origin: { id: record.eventId, label: kind(record.kind),
                              manifestId: props.model.R.readManifest?.manifestId },
                          }} />
                          <Show when={record.scope || memoryTaskId(record.entry)}>
                            <dl class="atk-event-context">
                              <Show when={record.scope}>
                                <div>
                                  <dt>{language.t("orchestra.atlas.activity.recordedScope")}</dt>
                                  <dd><code dir="ltr">{record.scope}</code></dd>
                                </div>
                              </Show>
                              <Show when={memoryTaskId(record.entry)}>
                                {(task) => (
                                  <div>
                                    <dt>{language.t("orchestra.atlas.activity.task")}</dt>
                                    <dd>
                                      <button
                                        type="button"
                                        class="atk-history-task"
                                        onClick={() => props.onOpenTask(stream.member, task(), record.eventId)}
                                      >
                                        <bdi dir="ltr">{task()}</bdi>
                                        <Icon name="arrow" />
                                      </button>
                                    </dd>
                                  </div>
                                )}
                              </Show>
                            </dl>
                          </Show>
                          <details class="atk-event-evidence">
                            <summary>
                              {language.t("orchestra.atlas.knowledge.origin")}
                              <Icon name="chev" />
                            </summary>
                            <dl class="atw-source-data">
                              <dt>{language.t("orchestra.atlas.activity.recordIdentity")}</dt>
                              <dd><code dir="ltr">{record.eventId}</code></dd>
                              <Show when={(delivery?.links ?? record.refs)?.length}>
                                <dt>{language.t("orchestra.atlas.activity.recordReferences")}</dt>
                                <dd><For each={delivery?.links ?? record.refs}>{(ref) => <code dir="ltr">{ref}</code>}</For></dd>
                              </Show>
                            </dl>
                          </details>
                        </div>
                      </article>
                    )
                  }}
                </For>
              </div>
              <Show when={stream.records.length > page.count}>
                <Btn
                  label={language.t("orchestra.atlas.knowledge.more")}
                  onClick={() => setPage("count", page.count + 40)}
                />
              </Show>
            </section>
          )}
        </For>
      </Show>
      <Show when={props.orientation !== false && history().orientation.length}>
        <section class="atk-history-stream" data-native-stream="orientation">
          <div class="atk-section-title">
            <h3>{language.t("orchestra.atlas.knowledge.projectOrientation")}</h3>
            <span>{language.t("orchestra.atlas.knowledge.recordCount", { count: history().orientation.length })}</span>
          </div>
          <div class="atk-timeline">
            <For each={history().orientation.slice(0, page.count)}>
              {(record) => (
                <article class="atk-event" data-native-event={record.eventId}>
                  <span class="atk-event-mark">
                    <Icon name="pin" />
                  </span>
                  <div class="atk-event-copy">
                    <header>
                      <h4 dir="auto">{record.label || language.t("orchestra.atlas.knowledge.projectOrientation")}</h4>
                      <span class="atk-state">
                        {language.t("orchestra.atlas.knowledge.sequence", { sequence: record.seq })}
                      </span>
                    </header>
                    <Show when={record.channel}>
                      <span class="atk-state" dir="auto">{record.channel}</span>
                    </Show>
                    <details class="atk-event-evidence">
                      <summary>
                        {language.t("orchestra.atlas.knowledge.origin")}
                        <Icon name="chev" />
                      </summary>
                      <code dir="ltr">{record.eventId}</code>
                      <Show when={record.supersedes.length}>
                        <p>{language.t("orchestra.atlas.knowledge.supersedesRecords")}</p>
                        <For each={record.supersedes}>{(id) => <code dir="ltr">{id}</code>}</For>
                      </Show>
                    </details>
                  </div>
                </article>
              )}
            </For>
          </div>
          <Show when={history().orientation.length > page.count}>
            <Btn
              label={language.t("orchestra.atlas.knowledge.more")}
              onClick={() => setPage("count", page.count + 40)}
            />
          </Show>
        </section>
      </Show>
    </section>
  )
}
