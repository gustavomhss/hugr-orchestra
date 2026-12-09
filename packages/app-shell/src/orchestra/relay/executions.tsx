import { createSignal, For, Show } from "solid-js"
import type { RelayDocument } from "./client"
import type { RelayRun, RelayRunStatus } from "./runs"
import { newestFirst, RUN_TONE, runHandle, span } from "./format"
import type { Flow } from "./graph"
import { stateLabel } from "./parts"
import { Receipt } from "./receipt"
import type { RelaySource } from "./source"
import { useRelayCopy } from "./ui"

const FILTERS = ["all", "running", "parked", "failed", "completed"] as const

// The Executions tab of one workflow: its runs on the left, the selected receipt on the right.
export function Executions(props: {
  document: RelayDocument
  flow: Flow
  runs: RelayRun[]
  selected: string | undefined
  source: RelaySource
  go: (path: string) => void
  onOpenStep: (run: RelayRun, wp: string) => void
  onCanvas: (run: RelayRun) => void
  onSession: (sessionID: string) => void
  onSelect: (run: RelayRun) => void
}) {
  const copy = useRelayCopy()
  const [filter, setFilter] = createSignal<"all" | RelayRunStatus>("all")
  const ordered = () => newestFirst(props.runs)
  const current = () =>
    ordered().find((run) => run.runID === props.selected) ?? (props.selected ? undefined : ordered()[0])
  const shown = () => ordered().filter((run) => filter() === "all" || run.status === filter())
  const focusRun = () => shown().find((run) => run.runID === current()?.runID) ?? shown()[0]
  return (
    <div class="wf-exec">
      <div class="wf-runs">
        <div class="wf-runs-filter" role="group" aria-label={copy.t("orchestra.workflows.runs.filter")}>
          <For each={FILTERS}>
            {(value) => (
              <button type="button" class="wf-tab" aria-pressed={filter() === value} onClick={() => setFilter(value)}>
                {value === "all"
                  ? copy.t("orchestra.workflows.filter.all")
                  : copy.t(`orchestra.workflows.state.${value}`)}
                <span
                  class="wf-count"
                  classList={{ warm: value === "parked" && props.runs.some((run) => run.status === "parked") }}
                >
                  {value === "all" ? props.runs.length : props.runs.filter((run) => run.status === value).length}
                </span>
              </button>
            )}
          </For>
        </div>
        <div class="wf-runs-list" role="listbox" aria-label={copy.t("orchestra.workflows.runs.list")} onKeyDown={(event) => {
          if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'))
          const index = buttons.indexOf(event.target as HTMLButtonElement)
          if (index < 0) return
          const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))
          event.preventDefault()
          buttons[next]?.focus()
          buttons[next]?.click()
        }}>
          <Show
            when={shown().length}
            fallback={
              <p class="wf-col-empty" role="status" style={{ margin: "8px" }}>
                {copy.t("orchestra.workflows.runs.noMatches")}
              </p>
            }
          >
            <For each={shown()}>
              {(run) => (
                <button
                  type="button"
                  class="wf-run"
                  role="option"
                  data-run={run.runID}
                  title={run.runID}
                  tabIndex={focusRun()?.runID === run.runID ? 0 : -1}
                  aria-selected={current()?.runID === run.runID}
                  onClick={() => props.onSelect(run)}
                >
                  <span class={`wf-dot ${RUN_TONE[run.status]}`} />
                  <b>
                    <bdi dir="ltr">#{runHandle(run.runID)}</bdi> · {stateLabel(copy, run)}
                  </b>
                  <em>{copy.clock(run.startedAt)}</em>
                  <small dir="auto">
                    {[
                      run.label,
                      run.version !== undefined ? `v${run.version}` : undefined,
                      span(run.startedAt, run.endedAt, Date.now()),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </button>
              )}
            </For>
          </Show>
        </div>
      </div>
      <div class="wf-receipt">
        <Show
          when={current()}
          fallback={
            <div class="wf-receipt-inner">
              <div class="mx-empty wf-empty" role="status" style={{ "margin-top": "40px" }}>
                <strong>
                  {copy.t(props.selected ? "orchestra.workflows.receipt.missing" : "orchestra.workflows.runs.empty")}
                </strong>
                {copy.t("orchestra.workflows.maestroOnly")}
              </div>
            </div>
          }
        >
          {(run) => (
            <Receipt
              run={run()}
              flow={props.flow}
              source={props.source}
              onOpenStep={(wp) => props.onOpenStep(run(), wp)}
              onCanvas={() => props.onCanvas(run())}
              onSession={props.onSession}
            />
          )}
        </Show>
      </div>
    </div>
  )
}
