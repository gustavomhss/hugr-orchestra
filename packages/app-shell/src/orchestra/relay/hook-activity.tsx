import { useNavigate } from "@solidjs/router"
import { createEffect, createMemo, For, on, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLayout } from "@/context/layout"
import { sessionHref } from "@/utils/session-route"
import { operationGlyph } from "./catalog"
import { decisionTime, type RelayDecision, type RelayInstall, type RelayNodeType } from "./client"
import { outcomeTone, triggerName } from "./details-hook"
import { CONDITION, conditionHolds, type Flow, type HookProbe, nodeOf, TRIGGER, walkHook } from "./graph"
import { Ic, NodeGlyph, RelayDialog, useRelayCopy } from "./ui"

// The subject of a command or a prompt is its sha256, never its text.
const HASH = /^[0-9a-f]{64}$/

// A path or a tool name is written by the agent, so it can carry characters that change what it reads as: a
// right-to-left override (U+202E) makes "photo" + override + "gpj.exe" display as "photoexe.jpg", and a zero-width
// space makes two names look the same. Controls and these invisible and bidirectional characters show as escapes
// (U+202E as \u{202e}) instead of acting.
const HIDDEN = /[\p{Cc}\u{61c}\u{200b}\u{200e}\u{200f}\u{2028}-\u{202e}\u{2060}\u{2066}-\u{2069}\u{feff}]/gu
const visible = (text: string) => text.replace(HIDDEN, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`)

// Every event the installed hooks handled, newest first. Rows come only from recorded decisions. "Allowed" only says
// that nothing restrictive fired, so those rows stay hidden until asked for.
export function ActivityRows(props: {
  decisions: RelayDecision[]
  hookName?: (installID: string) => string | undefined
  onOpen?: (installID: string) => void
}) {
  const copy = useRelayCopy()
  const layout = useLayout()
  const navigate = useNavigate()
  const [filter, setFilter] = createStore({ hook: "", outcome: "", allowed: false })
  const operation = (trigger: string) => trigger.split(".")[0] ?? trigger
  const timing = (trigger: string) => trigger.split(".")[1] ?? "before"
  const hooks = createMemo(() => [...new Set(props.decisions.map((decision) => decision.install))])
  const ofHook = createMemo(() =>
    props.decisions.filter((decision) => !filter.hook || decision.install === filter.hook),
  )
  const allowed = () => ofHook().filter((decision) => decision.outcome === "allowed").length
  const listed = createMemo(() => ofHook().filter((decision) => filter.allowed || decision.outcome !== "allowed"))
  const outcomes = () => [...new Set(listed().map((decision) => decision.outcome))].toSorted()
  const shown = createMemo(() =>
    listed()
      .filter((decision) => !filter.outcome || decision.outcome === filter.outcome)
      .toSorted((a, b) => b.ts - a.ts || b.seq - a.seq),
  )
  createEffect(() => {
    if (filter.hook && !hooks().includes(filter.hook)) setFilter({ hook: "", outcome: "" })
    if (filter.outcome && !outcomes().some((outcome) => outcome === filter.outcome)) setFilter("outcome", "")
  })
  const title = (decision: RelayDecision) => {
    const event = operation(decision.trigger)
    if (HASH.test(decision.subject) && event === "prompt") return copy.t("orchestra.hooks.activity.promptHidden")
    if (HASH.test(decision.subject) && (event === "command" || event === "tool"))
      return copy.t("orchestra.hooks.activity.commandHidden")
    const subject = visible(decision.subject.replaceAll("\n", ", ")) || visible(decision.tool ?? "")
    return subject ? <bdi dir="ltr">{subject}</bdi> : triggerName(copy, event, timing(decision.trigger))
  }
  // The chapter belongs to the selected server, so its sessions open there.
  const openSession = (sessionID: string) => navigate(sessionHref(layout.home.selection().server, sessionID))
  return (
    <div class="hk-activity">
      <div class="mx-toolbar hk-activity-filters">
        <Show when={props.hookName && hooks().length > 1}>
          <div class="mx-field hk-activity-hook">
            <select
              aria-label={copy.t("orchestra.hooks.activity.hookFilter")}
              value={filter.hook}
              onChange={(event) => setFilter({ hook: event.currentTarget.value, outcome: "" })}
            >
              <option value="">{copy.t("orchestra.hooks.activity.allHooks")}</option>
              <For each={hooks()}>
                {(install) => (
                  <option value={install} dir="auto">
                    {props.hookName?.(install) ?? copy.t("orchestra.hooks.activity.unnamedHook")}
                  </option>
                )}
              </For>
            </select>
          </div>
        </Show>
        <div class="wf-range" role="group" aria-label={copy.t("orchestra.hooks.activity.outcomeFilter")}>
          <button type="button" aria-pressed={!filter.outcome} onClick={() => setFilter("outcome", "")}>
            {copy.t("orchestra.hooks.activity.all")}
            <span class="wf-count">{listed().length}</span>
          </button>
          <For each={outcomes()}>
            {(outcome) => (
              <button
                type="button"
                aria-pressed={filter.outcome === outcome}
                onClick={() => setFilter("outcome", outcome)}
              >
                {copy.t(`orchestra.hooks.outcome.${outcome}`)}
                <span class="wf-count">{listed().filter((decision) => decision.outcome === outcome).length}</span>
              </button>
            )}
          </For>
        </div>
        <Show when={allowed()}>
          <button
            type="button"
            class="mx-link"
            aria-pressed={filter.allowed}
            onClick={() => setFilter({ allowed: !filter.allowed, outcome: "" })}
          >
            {filter.allowed
              ? copy.t("orchestra.hooks.activity.hideAllowed")
              : copy.t("orchestra.hooks.activity.showAllowed", { count: allowed() })}
          </button>
        </Show>
      </div>
      <Show
        when={shown().length}
        fallback={
          <p class="mx-empty hk-empty" role="status">
            {copy.t("orchestra.hooks.activity.noMatches")}
          </p>
        }
      >
        <div class="wf-lhead hk-activity-head" aria-hidden="true">
          <span />
          <span>{copy.t("orchestra.hooks.head.event")}</span>
          <span>{copy.t("orchestra.hooks.head.result")}</span>
          <span>{copy.t("orchestra.hooks.head.when")}</span>
          <span />
        </div>
        <div class="mx-table hk-activity-table" role="list" aria-label={copy.t("orchestra.hooks.tab.activity")}>
          <For each={shown()}>
            {(decision) => (
              <div class="mx-row wf-lrow hk-activity-row static" role="listitem" data-decision={decision.decision}>
                <span class="mx-mark wf-mark-glyph">
                  <NodeGlyph name={operationGlyph(operation(decision.trigger))} />
                </span>
                <div class="mx-grow">
                  <strong class="hk-activity-subject" dir="auto">{title(decision)}</strong>
                  <small>
                    {triggerName(copy, operation(decision.trigger), timing(decision.trigger))}
                    <Show when={decision.tool}>
                      {(tool) => (
                        <>
                          {" · "}
                          <bdi dir="ltr">{visible(tool())}</bdi>
                        </>
                      )}
                    </Show>
                    <Show when={props.hookName?.(decision.install)}>{(name) => <> · <bdi>{name()}</bdi></>}</Show>
                  </small>
                </div>
                <div>
                  <span class={`mx-badge ${outcomeTone(decision.outcome)}`}>
                    {copy.t(`orchestra.hooks.outcome.${decision.outcome}`)}
                  </span>
                </div>
                <div class="wf-state hk-activity-time">
                  <span>
                    {copy.clock(decisionTime(decision))}
                    <small> · {copy.when(decisionTime(decision))}</small>
                    <button
                      type="button"
                      class="mx-link hk-session-link"
                      title={decision.session}
                      onClick={() => openSession(decision.session)}
                    >
                      {copy.t("orchestra.hooks.activity.openSession")}
                    </button>
                  </span>
                </div>
                <div class="wf-actions">
                  <Show when={props.onOpen}>
                    <button
                      type="button"
                      class="mx-btn icon"
                      aria-label={copy.t("orchestra.hooks.activity.open")}
                      onClick={() => props.onOpen?.(decision.install)}
                    >
                      <svg class="wf-ic" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="m6.5 3.5 4.5 4.5-4.5 4.5" />
                      </svg>
                    </button>
                  </Show>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}

export function HookActivity(props: {
  decisions: RelayDecision[]
  loading: boolean
  installed: boolean
  install?: Pick<RelayInstall, "enabled" | "unpublished">
  flow: Flow
  profile: string
}) {
  const copy = useRelayCopy()
  return (
    <div class="mx-page hk-activity-page">
      <div class="mx-inner">
        <Show
          when={props.decisions.length}
          fallback={
            <div class="mx-empty wf-empty hk-empty" role="status" aria-busy={props.loading}>
              <span class="mx-mark">
                <Ic name="history" />
              </span>
              <strong>
                {copy.t(props.loading ? "orchestra.hooks.activity.loading" : "orchestra.hooks.activity.empty")}
              </strong>
              <Show when={!props.loading}>
                <p>
                  {copy.t(
                    props.install?.unpublished
                      ? "orchestra.hooks.row.unpublishedHint"
                      : props.install && !props.install.enabled
                        ? "orchestra.hooks.activity.emptyPaused"
                        : props.installed
                          ? "orchestra.hooks.activity.emptyInstalled"
                          : "orchestra.hooks.activity.emptyOff",
                  )}
                </p>
              </Show>
            </div>
          }
        >
          <ActivityRows decisions={props.decisions} />
        </Show>
        <p class="mx-note">{copy.t("orchestra.hooks.activity.note", { profile: props.profile })}</p>
      </div>
    </div>
  )
}

// A sample call per concrete operation, as the runtime reports it: the tool ID, and the path or command it carries.
// Session events carry none of these, so their conditions on path, command and tool take No.
const SAMPLE_TOOL: Record<string, string> = {
  read: "read",
  edit: "edit",
  write: "write",
  command: "bash",
  tool: "webfetch",
}
const SAMPLE = { path: "src/generated/client.ts", command: "git push origin dev" }
const CALLS = ["read", "edit", "write", "command", "tool"] as const

// Walks this draft with a sample call. Nothing is blocked, installed or executed.
type HookTestResult = { path: string[]; result: string; label: string }
type HookTestStep = { id: string; branch: "yes" | "no" | "pass" | undefined }
type HookTestMessage = { node: string; name: string; text: string }

export function TestDialog(props: {
  flow: Flow
  types: RelayNodeType[] | undefined
  onClose: () => void
  onResult: (result: HookTestResult) => void
  onInvalidate?: () => void
}) {
  const copy = useRelayCopy()
  const trigger = () => props.flow.nodes.find((node) => node.type === TRIGGER)
  const event = () => String(trigger()?.parameters.operation ?? "edit")
  const timing = () => String(trigger()?.parameters.timing ?? "before")
  const toolCall = () => SAMPLE_TOOL[event()] !== undefined
  const first = event() === "tool" ? "edit" : event()
  const [sample, setSample] = createStore({
    operation: first,
    tool: SAMPLE_TOOL[first] ?? "",
    path: SAMPLE.path,
    command: SAMPLE.command,
    invalid: false,
    result: undefined as (HookTestResult & { steps: HookTestStep[]; messages: HookTestMessage[] }) | undefined,
  })
  const invalidate = () => {
    setSample({ invalid: false, result: undefined })
    props.onInvalidate?.()
  }
  // A result belongs to one draft and one sample. Editing either clears it, including the canvas preview.
  createEffect(
    on(
      [() => props.flow.nodes, () => props.flow.edges, () => props.flow.phases],
      () => {
        const operation = event() === "tool" ? (SAMPLE_TOOL[sample.operation] ? sample.operation : "edit") : event()
        if (operation !== sample.operation) setSample({ operation, tool: SAMPLE_TOOL[operation] ?? "" })
        invalidate()
      },
      { defer: true },
    ),
  )
  const file = () => sample.operation === "read" || sample.operation === "edit" || sample.operation === "write"
  const run = () => {
    const probe: HookProbe = {
      operation: sample.operation,
      timing: timing(),
      ...(toolCall() ? { tool: sample.tool } : {}),
      ...(file() ? { path: sample.path } : {}),
      ...(sample.operation === "command" ? { command: sample.command } : {}),
    }
    const walked = walk(props.flow, probe)
    if (!walked) {
      invalidate()
      return setSample("invalid", true)
    }
    const result = {
      path: walked.path,
      result: walked.actions.length
        ? walked.actions.map((node) => node.name).join(" → ")
        : copy.t("orchestra.hooks.testDialog.noAction"),
      label: file()
        ? sample.path
        : sample.operation === "command"
          ? sample.command
          : toolCall()
            ? sample.tool
            : triggerName(copy, event(), timing()),
    }
    setSample({
      invalid: false,
      result: {
        ...result,
        messages: walked.actions.flatMap((node) => {
          const text = String(node.parameters.message ?? "")
          return text.trim() ? [{ node: node.id, name: node.name, text }] : []
        }),
        steps: walked.path.map((id): HookTestStep => {
          const node = nodeOf(props.flow, id)
          return {
            id,
            branch:
              node?.type === CONDITION
                ? conditionHolds(node.parameters, probe)
                  ? "yes"
                  : "no"
                : node?.type === "relay.hookVerify"
                  ? "pass"
                  : undefined,
          }
        }),
      },
    })
    props.onResult(result)
  }
  const labels = {
    tool: "orchestra.hooks.field.tool",
    path: "orchestra.hooks.field.path",
    command: "orchestra.hooks.field.command",
  } as const
  const ports = {
    yes: "orchestra.hooks.port.yes",
    no: "orchestra.hooks.port.no",
    pass: "orchestra.hooks.port.pass",
  } as const
  const field = (key: "tool" | "path" | "command") => (
    <label class="mx-field">
      <span>{copy.t(labels[key])}</span>
      <input
        class="hk-test-input"
        dir="ltr"
        value={sample[key]}
        spellcheck={false}
        autocomplete="off"
        onInput={(input) => {
          setSample(key, input.currentTarget.value)
          invalidate()
        }}
      />
    </label>
  )
  return (
    <RelayDialog
      title={copy.t("orchestra.hooks.testDialog.title")}
      description={copy.t("orchestra.hooks.testDialog.description")}
      onClose={props.onClose}
      onSubmit={run}
      foot={
        <>
          <button type="button" class="mx-btn" onClick={props.onClose}>
            {copy.t(sample.result ? "orchestra.workflows.details.done" : "orchestra.workflows.dialog.cancel")}
          </button>
          <button type="submit" class="mx-btn primary" disabled={!trigger()}>
            <Ic name="test" />
            {copy.t("orchestra.hooks.testDialog.run")}
          </button>
        </>
      }
    >
      <div class="hk-test" data-slot="hook-test">
        <Show
          when={trigger()}
          fallback={
            <p class="mx-error" role="alert">
              {copy.t("orchestra.hooks.testDialog.noTrigger")}
            </p>
          }
        >
          <dl class="wf-kv hk-test-event">
            <dt>{copy.t("orchestra.hooks.details.event")}</dt>
            <dd>{triggerName(copy, event(), timing(), props.types)}</dd>
          </dl>
          <Show when={toolCall()} fallback={<p class="mx-note">{copy.t("orchestra.hooks.testDialog.noSubject")}</p>}>
            <Show when={event() === "tool"}>
              <label class="mx-field">
                <span>{copy.t("orchestra.hooks.testDialog.call")}</span>
                <select
                  value={sample.operation}
                  onChange={(input) => {
                    setSample({
                      operation: input.currentTarget.value,
                      tool: SAMPLE_TOOL[input.currentTarget.value] ?? "",
                    })
                    invalidate()
                  }}
                >
                  <For each={CALLS}>
                    {(call) => <option value={call}>{copy.t(`orchestra.hooks.testDialog.call.${call}`)}</option>}
                  </For>
                </select>
              </label>
            </Show>
            {field("tool")}
            <Show when={file()}>{field("path")}</Show>
            <Show when={sample.operation === "command"}>{field("command")}</Show>
          </Show>
          <Show when={sample.invalid}>
            <p class="mx-error" role="alert">
              {copy.t("orchestra.hooks.testDialog.invalid")}
            </p>
          </Show>
          <Show when={sample.result}>
            {(result) => (
              <section class="hk-test-result" data-slot="hook-test-result" role="status" aria-live="polite">
                <div class="hk-test-result-head">
                  <span class="mx-mark">
                    <Ic name="test" />
                  </span>
                  <div>
                    <strong>{result().result}</strong>
                    <p>{copy.t("orchestra.hooks.canvas.graphOnly")}</p>
                  </div>
                </div>
                <h3>{copy.t("orchestra.hooks.testDialog.path")}</h3>
                <ol class="hk-test-path" data-slot="hook-test-path">
                  <For each={result().steps}>
                    {(step, index) => (
                      <li data-node={step.id}>
                        <span class="hk-test-node" dir="auto">{nodeOf(props.flow, step.id)?.name}</span>
                        <Show when={step.branch}>
                          {(branch) => (
                            <span class="hk-test-branch" data-port={branch()}>
                              {copy.t(ports[branch()])}
                            </span>
                          )}
                        </Show>
                        <Show when={index() < result().steps.length - 1}>
                          <Ic name="chevron" />
                        </Show>
                      </li>
                    )}
                  </For>
                </ol>
                <For each={result().messages}>
                  {(message) => (
                    <div class="hk-test-message" data-slot="hook-test-message" data-node={message.node}>
                      <h3 dir="auto">{message.name}</h3>
                      <p dir="auto">{message.text}</p>
                    </div>
                  )}
                </For>
              </section>
            )}
          </Show>
        </Show>
      </div>
    </RelayDialog>
  )
}

// The runtime matcher never throws; should a pattern ever make the walk throw, the dialog says so instead of
// silently staying open.
function walk(flow: Flow, probe: HookProbe) {
  try {
    return walkHook(flow, probe)
  } catch {
    return undefined
  }
}
