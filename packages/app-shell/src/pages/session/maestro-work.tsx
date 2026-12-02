import { Icon } from "@orchestra/ui/icon"
import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { agentKey } from "@/context/agent-identity"
import { avatarUrl } from "@/orchestra/avatars"
import type { Agent } from "@/v2-wire"
import { RecordTime } from "./governance-records"
import { MaestroRecordBrowser } from "./maestro-record-browser"
import { MaestroResponse } from "./maestro-response"
import type { DelegationRecord } from "./orchestra-governance-data"
import type { TasksItem } from "./tasks-data"

// The same labels and projection as the session's Tasks and Activity surfaces.
const states = {
  running: "session.tasks.state.running",
  "needs-input": "session.tasks.state.needsInput",
  completed: "session.tasks.state.completed",
  error: "session.tasks.state.failed",
  interrupted: "ui.message.interrupted",
  unknown: "orchestra.tasks.state.unknown",
} as const satisfies Record<TasksItem["state"], string>

export function MaestroWork(props: {
  tasks: readonly TasksItem[]
  records: readonly DelegationRecord[]
  agents?: readonly Agent[]
  partial: boolean
  onShow: (turnID: string) => void
  onOpen: (task: TasksItem) => void
  onChat: () => void
}) {
  const language = useLanguage()
  const portrait = (task: TasksItem) => {
    const agent = props.agents?.find((item) => agentKey(item) === task.agentID)
    return avatarUrl(agent?.avatar || (task.agentID ? `lib:seat-${task.agentID}` : undefined))
  }
  return (
    <Show
      when={props.tasks.length}
      fallback={
        <div class="mx-empty orchestra-governance-empty maestro-work-empty">
          <span class="mx-mark">
            <Icon name="branch" size="small" />
          </span>
          <strong>{language.t("orchestra.governance.work.empty.title")}</strong>
          <p>
            {language.t(
              props.partial ? "orchestra.governance.work.empty.loaded" : "orchestra.governance.work.empty.body",
            )}
          </p>
          <button type="button" class="mx-btn" onClick={props.onChat}>
            {language.t("orchestra.governance.work.chat")}
          </button>
        </div>
      }
    >
      <MaestroRecordBrowser
        records={props.tasks}
        label={language.t("orchestra.governance.work.list")}
        backLabel={language.t("orchestra.governance.records.back")}
        title={(task) => task.headline}
        state={(task) => task.state}
        leading={(task) => <WorkPortrait task={task} portrait={portrait(task)} />}
        meta={(task) => (
          <>
            <span class="maestro-row-state" data-state={task.state}>
              {language.t(states[task.state])}
            </span>
            <RecordTime time={task.startTime} />
          </>
        )}
      >
        {(task) => (
          <WorkResult
            task={task()}
            portrait={portrait(task())}
            record={props.records.find(
              (record) =>
                record.key === task().sourcePartID &&
                record.messageID === task().sourceMessageID &&
                record.state !== "unverified",
            )}
            onShow={props.onShow}
            onOpen={props.onOpen}
          />
        )}
      </MaestroRecordBrowser>
    </Show>
  )
}

function WorkResult(props: {
  task: TasksItem
  portrait?: string
  record?: DelegationRecord
  onShow: (turnID: string) => void
  onOpen: (task: TasksItem) => void
}) {
  const language = useLanguage()
  return (
    <article
      class="orchestra-governance-record maestro-work-record"
      data-kind={props.task.kind}
      data-state={props.task.state}
    >
      <div class="orchestra-governance-record-main">
        <header class="maestro-record-heading">
          <div class="maestro-record-title-row">
            <h2 class="orchestra-governance-kind" dir="auto">
              {props.task.headline}
            </h2>
            <Show when={props.task.childId}>
              <button type="button" class="mx-btn maestro-record-action" onClick={() => props.onOpen(props.task)}>
                {language.t("orchestra.governance.work.openAgent")}
                <Icon name="arrow-right" size="small" />
              </button>
            </Show>
          </div>
          <div class="maestro-record-meta">
            <span class="maestro-work-agent">
              <WorkPortrait task={props.task} portrait={props.portrait} />
              <bdi>
                {props.task.agent ??
                  language.t(
                    props.task.kind === "agent"
                      ? "orchestra.governance.work.delegation"
                      : "orchestra.governance.work.shell",
                  )}
              </bdi>
            </span>
            <span
              class="mx-badge orchestra-governance-state"
              classList={{ good: props.task.state === "completed", bad: props.task.state === "error" }}
            >
              {language.t(states[props.task.state])}
            </span>
            <RecordTime time={props.task.startTime} />
            <Show when={props.task.originUserMessageID}>
              {(turn) => (
                <button type="button" class="mx-link maestro-record-source" onClick={() => props.onShow(turn())}>
                  {language.t("orchestra.governance.work.source")}
                  <Icon name="arrow-right" size="small" />
                </button>
              )}
            </Show>
          </div>
        </header>
        <Show when={props.record?.detail}>
          {(detail) => (
            <p class="orchestra-governance-reason" dir="auto">
              {detail()}
            </p>
          )}
        </Show>
        <Show
          when={props.record?.output}
          fallback={
            <p class="orchestra-governance-note maestro-work-pending">
              {language.t(
                props.task.state === "running" || props.task.state === "needs-input"
                  ? "orchestra.governance.work.result.pending"
                  : "orchestra.governance.work.result.unavailable",
              )}
            </p>
          }
        >
          {(output) => (
            <section class="maestro-work-result">
              <h3>{language.t("orchestra.governance.work.result")}</h3>
              <Show when={props.record?.partial}>
                <p class="orchestra-governance-note">{language.t("orchestra.governance.output.partial")}</p>
              </Show>
              <MaestroResponse text={output()} class="maestro-work-output" />
            </section>
          )}
        </Show>
        <details class="orchestra-governance-details">
          <summary tabIndex={0}>
            {language.t("orchestra.governance.record.details")}
            <Icon name="chevron-down" size="small" />
          </summary>
          <dl class="orchestra-governance-facts">
            <Show when={props.task.childId}>
              {(session) => (
                <div>
                  <dt>{language.t("orchestra.governance.work.child")}</dt>
                  <dd>
                    <code dir="ltr">{session()}</code>
                  </dd>
                </div>
              )}
            </Show>
            <Show when={props.task.sourceMessageID}>
              {(message) => (
                <div>
                  <dt>{language.t("orchestra.governance.source")}</dt>
                  <dd>
                    <code dir="ltr">{message()}</code>
                  </dd>
                </div>
              )}
            </Show>
          </dl>
          <Show when={props.record?.output}>
            {(output) => (
              <details class="orchestra-governance-output">
                <summary tabIndex={0}>
                  {language.t("orchestra.governance.output")}
                  <Icon name="chevron-down" size="small" />
                </summary>
                <pre dir="auto">{output()}</pre>
              </details>
            )}
          </Show>
          <Show when={!props.task.originUserMessageID}>
            <p class="orchestra-governance-note">{language.t("orchestra.governance.sourceUnavailable")}</p>
          </Show>
        </details>
      </div>
    </article>
  )
}

function WorkPortrait(props: { task: TasksItem; portrait?: string }) {
  return (
    <Show
      when={props.portrait}
      fallback={
        <span class="maestro-work-mark">
          <Icon name={props.task.kind === "shell" ? "terminal" : "branch"} size="small" />
        </span>
      }
    >
      {(url) => <img class="maestro-work-portrait" src={url()} alt="" />}
    </Show>
  )
}
