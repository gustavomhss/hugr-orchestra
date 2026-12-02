import { Icon } from "@orchestra/ui/icon"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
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
  partial: boolean
  onShow: (turnID: string) => void
  onOpen: (task: TasksItem) => void
  onChat: () => void
}) {
  const language = useLanguage()
  return (
    <Show
      when={props.tasks.length}
      fallback={
        <div class="orchestra-governance-empty maestro-work-empty">
          <Icon name="branch" size="large" />
          <strong>{language.t("orchestra.governance.work.empty.title")}</strong>
          <p>
            {language.t(
              props.partial ? "orchestra.governance.work.empty.loaded" : "orchestra.governance.work.empty.body",
            )}
          </p>
          <ButtonV2 size="small" variant="neutral" onClick={props.onChat}>
            {language.t("orchestra.governance.work.chat")}
          </ButtonV2>
        </div>
      }
    >
      <MaestroRecordBrowser
        records={props.tasks}
        label={language.t("orchestra.governance.work.list")}
        title={(task) => task.headline}
        meta={(task) => (
          <>
            <span>{language.t(states[task.state])}</span>
            <RecordTime time={task.startTime} />
          </>
        )}
      >
        {(task) => (
          <WorkResult
            task={task()}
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
      <div class="orchestra-governance-side">
        <RecordTime time={props.task.startTime} />
        <Show when={props.task.originUserMessageID}>
          {(turn) => (
            <ButtonV2 size="small" variant="ghost" onClick={() => props.onShow(turn())}>
              {language.t("orchestra.governance.showInChat")}
              <Icon name="arrow-right" size="small" />
            </ButtonV2>
          )}
        </Show>
      </div>
      <div class="orchestra-governance-record-main">
        <div class="maestro-work-byline">
          <span class="orchestra-governance-eyebrow">
            {language.t(
              props.task.kind === "agent" ? "orchestra.governance.work.delegation" : "orchestra.governance.work.shell",
            )}
          </span>
          <span class="orchestra-governance-state">{language.t(states[props.task.state])}</span>
        </div>
        <h2 class="orchestra-governance-kind" dir="auto">
          {props.task.headline}
        </h2>
        <Show when={props.task.agent}>
          {(name) => (
            <p class="maestro-work-agent">
              {language.t("orchestra.governance.work.agent")} <bdi>{name()}</bdi>
            </p>
          )}
        </Show>
        <Show when={props.task.childId}>
          <div>
            <ButtonV2 size="small" variant="neutral" onClick={() => props.onOpen(props.task)}>
              {language.t("orchestra.governance.work.open")}
              <Icon name="arrow-right" size="small" />
            </ButtonV2>
          </div>
        </Show>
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
            <p class="orchestra-governance-note">{language.t("orchestra.governance.work.result.unavailable")}</p>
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
