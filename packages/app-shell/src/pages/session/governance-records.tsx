import { Icon } from "@orchestra/ui/icon"
import { createMemo, createUniqueId, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { GovernanceKind, GovernanceRecord } from "./orchestra-governance-data"
import { MaestroRecordBrowser } from "./maestro-record-browser"
import { MaestroResponse } from "./maestro-response"
import { formatRecordTime } from "./maestro-record-time"

const kinds = {
  admission: "orchestra.governance.kind.admission",
  catalog: "orchestra.governance.kind.catalog",
  plan: "orchestra.governance.kind.plan",
  context: "orchestra.governance.kind.context",
  validation: "orchestra.governance.kind.validation",
  review: "orchestra.governance.kind.review",
  lucy: "orchestra.governance.kind.lucy",
  presentation: "orchestra.governance.kind.presentation",
  decision: "orchestra.governance.kind.decision",
  authorization: "orchestra.governance.kind.authorization",
} as const satisfies Record<GovernanceKind, string>

const marks = {
  admission: "prompt",
  catalog: "archive",
  plan: "brain",
  context: "brain",
  validation: "check-small",
  review: "shield",
  lucy: "shield",
  presentation: "prompt",
  decision: "check-small",
  authorization: "check-small",
} as const

const states = {
  recorded: "orchestra.governance.state.recorded",
  hold: "orchestra.governance.state.hold",
  running: "orchestra.governance.state.running",
  failed: "orchestra.governance.state.failed",
  interrupted: "orchestra.governance.state.interrupted",
  unavailable: "orchestra.governance.state.unavailable",
  unverified: "orchestra.governance.state.unverified",
  superseded: "orchestra.governance.state.superseded",
} as const

const reasons = {
  unreadable: "orchestra.governance.reason.unreadable",
  foreign: "orchestra.governance.reason.foreign",
  synthetic: "orchestra.governance.reason.synthetic",
  superseded: "orchestra.governance.reason.superseded",
  interrupted: "orchestra.governance.reason.interrupted",
  unconfirmed: "orchestra.governance.reason.unconfirmed",
  noReceipt: "orchestra.governance.reason.noReceipt",
} as const

const outcomes = {
  ORIENT: "orchestra.governance.outcome.orient",
  CLARIFY: "orchestra.governance.outcome.clarify",
  READY_TO_DRAFT: "orchestra.governance.outcome.ready",
  GROUNDED: "orchestra.governance.outcome.grounded",
  UNGROUNDED: "orchestra.governance.outcome.ungrounded",
  VALID: "orchestra.governance.outcome.valid",
  INVALID: "orchestra.governance.outcome.invalid",
  HOLD: "orchestra.governance.state.hold",
  APPROVE: "orchestra.governance.outcome.approved",
  APPROVED: "orchestra.governance.outcome.approved",
  FIX_FIRST: "orchestra.governance.outcome.changes",
  REJECT: "orchestra.governance.outcome.rejected",
  DECLINED: "orchestra.governance.outcome.declined",
  PENDING: "orchestra.governance.outcome.pending",
} as const

function stateLabel(record: GovernanceRecord) {
  return record.reason === "noReceipt" ? "orchestra.governance.state.noReceipt" : states[record.state]
}

export function GovernanceRecords(props: {
  records: GovernanceRecord[]
  empty: string
  onShow: (turnID: string) => void
}) {
  const language = useLanguage()
  return (
    <Show
      when={props.records.length > 0}
      fallback={
        <div class="mx-empty orchestra-governance-empty" role="status">
          <span class="mx-mark">
            <Icon name="archive" size="small" />
          </span>
          <strong>{language.t("orchestra.governance.empty.title")}</strong>
          <p dir="auto">{props.empty}</p>
        </div>
      }
    >
      <MaestroRecordBrowser
        records={props.records}
        label={language.t("orchestra.governance.records")}
        backLabel={language.t("orchestra.governance.records.back")}
        title={(record) => record.plan?.goal ?? language.t(kinds[record.kind])}
        state={(record) => record.state}
        leading={(record) => (
          <span class="maestro-work-mark">
            <Icon name={marks[record.kind]} size="small" />
          </span>
        )}
        meta={(record) => (
          <>
            <span class="maestro-row-state" data-state={record.state}>
              {language.t(stateLabel(record))}
            </span>
            <RecordTime time={record.time} />
          </>
        )}
      >
        {(record) => <GovernanceRecordRow record={record()} onShow={props.onShow} />}
      </MaestroRecordBrowser>
    </Show>
  )
}

function GovernanceRecordRow(props: { record: GovernanceRecord; onShow: (turnID: string) => void }) {
  const language = useLanguage()
  const id = createUniqueId()
  const outcome = () => {
    const value = props.record.outcome
    return value && Object.hasOwn(outcomes, value) ? language.t(outcomes[value as keyof typeof outcomes]) : value
  }
  return (
    <article class="orchestra-governance-record" data-kind={props.record.kind} data-state={props.record.state}>
      <div class="orchestra-governance-record-main">
        <header class="maestro-record-heading">
          <Show when={props.record.plan}>
            <span class="orchestra-governance-eyebrow">{language.t(kinds[props.record.kind])}</span>
          </Show>
          <h2
            class="orchestra-governance-kind"
            classList={{ "maestro-plan-goal": !!props.record.plan }}
            id={`${id}-kind`}
            dir={props.record.plan ? "auto" : undefined}
          >
            {props.record.plan?.goal ?? language.t(kinds[props.record.kind])}
          </h2>
          <div class="maestro-record-meta">
            <Show when={props.record.state !== "recorded" || !outcome()}>
              <span class="mx-badge orchestra-governance-state" classList={{ bad: props.record.state === "failed" }}>
                {language.t(stateLabel(props.record))}
              </span>
            </Show>
            <Show when={outcome()}>
              {(label) => (
                <span
                  class="mx-badge orchestra-governance-verdict"
                  classList={{ bad: props.record.outcome === "REJECT" }}
                  data-outcome={props.record.outcome}
                >
                  {label()}
                </span>
              )}
            </Show>
            <RecordTime time={props.record.time} />
            <Show when={props.record.turnID}>
              {(turn) => (
                <button
                  type="button"
                  id={`${id}-show`}
                  class="mx-link maestro-record-source"
                  aria-labelledby={`${id}-show ${id}-kind`}
                  onClick={() => props.onShow(turn())}
                >
                  <bdi>
                    {language.t(
                      props.record.state === "hold"
                        ? "orchestra.governance.inspect"
                        : "orchestra.governance.showInChat",
                    )}
                  </bdi>
                  <Icon name="arrow-right" size="small" />
                </button>
              )}
            </Show>
          </div>
        </header>
        <Show when={props.record.plan}>
          {(plan) => (
            <div class="maestro-plan">
              <For each={["acceptance", "scope", "constraints", "assumptions", "risks"] as const}>
                {(field) => (
                  <Show when={plan()[field].length}>
                    <section class="maestro-plan-section">
                      <h3>{language.t(`orchestra.governance.plan.${field}`)}</h3>
                      <ul>
                        <For each={plan()[field]}>{(item) => <li dir="auto">{item}</li>}</For>
                      </ul>
                    </section>
                  </Show>
                )}
              </For>
            </div>
          )}
        </Show>
        <Show when={props.record.context}>
          {(context) => (
            <dl class="orchestra-governance-facts maestro-context-facts">
              <div>
                <dt>{language.t("orchestra.governance.context.mode")}</dt>
                <dd>
                  {language.t(
                    context().mode === "GROUNDED"
                      ? "orchestra.governance.outcome.grounded"
                      : "orchestra.governance.outcome.ungrounded",
                  )}
                </dd>
              </div>
              <div>
                <dt>{language.t("orchestra.governance.context.skills")}</dt>
                <dd>{context().skillCount}</dd>
              </div>
            </dl>
          )}
        </Show>
        <Show when={governanceReason(language, props.record)}>
          {(text) => (
            <p class="orchestra-governance-reason" dir="auto">
              {text()}
            </p>
          )}
        </Show>
        <Show when={props.record.reason === "noReceipt" && props.record.output}>
          {(output) => (
            <section class="maestro-review-result">
              <h3>{language.t("orchestra.governance.review.output")}</h3>
              <Show when={props.record.partial}>
                <p class="orchestra-governance-note">{language.t("orchestra.governance.output.partial")}</p>
              </Show>
              <MaestroResponse text={output()} class="maestro-review-output" />
            </section>
          )}
        </Show>
        <Show when={props.record.review}>
          {(review) => (
            <div class="orchestra-governance-findings">
              <div class="orchestra-governance-findings-heading">
                <strong>{language.t("orchestra.governance.findings")}</strong>
                <span>{review().findings.length}</span>
              </div>
              <Show
                when={review().findings.length > 0}
                fallback={<p class="orchestra-governance-note" role="status">{language.t("orchestra.governance.findings.empty")}</p>}
              >
                <ul>
                  <For each={review().findings}>
                    {(finding) => (
                      <li
                        class="orchestra-governance-finding"
                        data-severity={finding.severity}
                        data-finding-id={finding.id}
                        data-path={finding.path}
                        data-line={finding.line}
                      >
                        <div class="orchestra-governance-finding-head">
                          <Show when={finding.severity}>
                            {(severity) => <span class="orchestra-governance-severity">{severity()}</span>}
                          </Show>
                          <Show when={finding.message ?? finding.rule}>
                            {(message) => (
                              <p class="maestro-finding-message" dir="auto">
                                {message()}
                              </p>
                            )}
                          </Show>
                        </div>
                        <div class="maestro-finding-location">
                          <code dir="ltr">
                            {finding.path}:{finding.line}
                            {finding.endLine ? `–${finding.endLine}` : ""}
                          </code>
                          <Show when={finding.status}>
                            {(status) => (
                              <span class="orchestra-governance-note">
                                {language.t(`orchestra.governance.finding.${status()}`)}
                              </span>
                            )}
                          </Show>
                        </div>
                        <Show when={finding.suggestedTest}>
                          {(suggestion) => (
                            <p class="orchestra-governance-note" dir="auto">
                              <strong>{language.t("orchestra.governance.finding.test")}</strong> {suggestion()}
                            </p>
                          )}
                        </Show>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </div>
          )}
        </Show>
        <details class="orchestra-governance-details">
          <summary tabIndex={0}>
            {language.t("orchestra.governance.record.details")}
            <Icon name="chevron-down" size="small" />
          </summary>
          <dl class="orchestra-governance-facts">
            <Show when={props.record.id}>
              {(value) => (
                <div>
                  <dt>{language.t("orchestra.governance.record.id")}</dt>
                  <dd>
                    <code dir="ltr" title={value()}>
                      {value()}
                    </code>
                  </dd>
                </div>
              )}
            </Show>
            <Show when={props.record.extra}>
              {(value) => (
                <div>
                  <dt>{language.t("orchestra.governance.record.reference")}</dt>
                  <dd>
                    <code dir="ltr" title={value()}>
                      {value()}
                    </code>
                  </dd>
                </div>
              )}
            </Show>
            <Show when={props.record.outcome}>
              {(value) => (
                <div>
                  <dt>{language.t("orchestra.governance.record.outcome")}</dt>
                  <dd>
                    <code dir="ltr">{value()}</code>
                  </dd>
                </div>
              )}
            </Show>
            <div>
              <dt>{language.t("orchestra.governance.source")}</dt>
              <dd>
                <code dir="ltr" title={props.record.messageID}>
                  {props.record.messageID}
                </code>
              </dd>
            </div>
            <Show when={props.record.review?.routingDigest}>
              {(value) => (
                <div>
                  <dt>{language.t("orchestra.governance.record.routing")}</dt>
                  <dd>
                    <code dir="ltr">{value()}</code>
                  </dd>
                </div>
              )}
            </Show>
            <Show when={props.record.review?.catalogDigest}>
              {(value) => (
                <div>
                  <dt>{language.t("orchestra.governance.record.catalog")}</dt>
                  <dd>
                    <code dir="ltr">{value()}</code>
                  </dd>
                </div>
              )}
            </Show>
          </dl>
          <Show when={!props.record.turnID}>
            <p class="orchestra-governance-note">{language.t("orchestra.governance.sourceUnavailable")}</p>
          </Show>
          <Show when={props.record.output}>
            {(output) => (
              <details class="orchestra-governance-output">
                <summary tabIndex={0}>
                  {language.t("orchestra.governance.output")}
                  <Icon name="chevron-down" size="small" />
                </summary>
                <Show when={props.record.partial}>
                  <p>{language.t("orchestra.governance.output.partial")}</p>
                </Show>
                <pre dir="auto" tabIndex={0} aria-label={language.t("orchestra.governance.output")}>{output()}</pre>
              </details>
            )}
          </Show>
        </details>
      </div>
    </article>
  )
}

export function governanceReason(language: ReturnType<typeof useLanguage>, record: GovernanceRecord) {
  if (record.reason) return language.t(reasons[record.reason])
  if (record.detail) return record.detail
  if (record.state === "hold") return language.t("orchestra.governance.reason.unknown")
}

export function RecordTime(props: { time?: number }) {
  const language = useLanguage()
  const time = createMemo(() => formatRecordTime(props.time, language.intl()))
  return (
    <Show
      when={time()}
      fallback={<span class="orchestra-governance-time">{language.t("orchestra.governance.time.unknown")}</span>}
    >
      {(value) => (
        <time class="orchestra-governance-time" dateTime={value().iso}>
          {value().label}
        </time>
      )}
    </Show>
  )
}
