import { For, Show, type JSX } from "solid-js"
import { useLanguage } from "@/context/language"
import { Ring, Seat } from "./parts"
import { age, steps, waitingOn, type Issue, type Snapshot, type Trail } from "./model"
import { Ticks } from "./trail"

// Both card surfaces share the Board's live selection, replay and keyboard ownership.
export function createBoardCards(input: {
  store: { snapshot?: Snapshot; peek?: string; drop?: string; trails: Record<string, Trail> }
  epics: () => ReadonlyMap<number, string>
  replay: { changed: (issue: number) => boolean; moved: (issue: number) => boolean }
  tab: (ref: string) => number
  onOpen: (ref: string) => void
  onKeyDown: (event: KeyboardEvent, ref: string) => void
  onFocus: (ref: string) => void
  droppable: (ref: string, issue: number) => Pick<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "onDragOver" | "onDragLeave" | "onDrop">
}) {
  const t = useLanguage().t

  const Card = (props: { issue: Issue }) => {
    const progress = () => steps(props.issue)
    const question = () => (input.store.snapshot ? waitingOn(input.store.snapshot, props.issue) : undefined)
    const epic = () => (props.issue.epic === null ? undefined : input.epics().get(props.issue.epic))
    const after = () =>
      props.issue.dependsOn.filter(
        (ref) => input.store.snapshot?.issues.find((issue) => issue.ref === ref)?.stage !== "shipped",
      )
    return (
      <button
        type="button"
        class="board-card"
        classList={{
          "board-held": props.issue.paused,
          "board-open": input.store.peek === props.issue.ref,
          "board-drop": input.store.drop === props.issue.ref,
        }}
        data-ref={props.issue.ref}
        data-stage={props.issue.stage}
        data-changed={input.replay.changed(props.issue.number)}
        data-moved={input.replay.moved(props.issue.number)}
        tabindex={input.tab(props.issue.ref)}
        onClick={() => input.onOpen(props.issue.ref)}
        onKeyDown={(event) => input.onKeyDown(event, props.issue.ref)}
        onFocus={() => input.onFocus(props.issue.ref)}
        {...input.droppable(props.issue.ref, props.issue.number)}
      >
        <span class="board-card-top">
          <span class="board-id">{props.issue.ref}</span>
          <Show when={epic()}>{(title) => <span class="board-epic">{title()}</span>}</Show>
        </span>
        <span class="board-card-title">{props.issue.title}</span>
        <Show when={props.issue.stage === "building" && !props.issue.paused && progress().now}>
          {(now) => (
            <span class="board-now">
              <span>{now()}</span>
              <i class="board-caret" aria-hidden="true" />
            </span>
          )}
        </Show>
        <Show when={props.issue.stage === "building" && progress().total > 0}>
          <span class="board-steps">
            <span class="board-track" aria-hidden="true">
              <For each={props.issue.steps}>
                {(item) => <i data-state={item.status === "skipped" ? "done" : item.status} />}
              </For>
            </span>
            {t("orchestra.board.steps.of", { current: progress().current ?? progress().done, total: progress().total })}
          </span>
        </Show>
        <Show when={props.issue.paused}>
          <span class="board-held-note">
            {question() ? t("orchestra.board.paused.answer") : t("orchestra.board.paused.plain")}
          </span>
        </Show>
        <Show when={props.issue.holdBeforeMerge}>
          <span class="board-held-note">{t("orchestra.board.hold")}</span>
        </Show>
        <Show when={props.issue.stage === "review"}>
          <Ticks trail={input.store.trails[props.issue.ref]} />
        </Show>
        <span class="board-card-foot">
          <Seat seat={props.issue.seat} />
          <Show when={props.issue.prNumber}>{(pr) => <span class="board-mono">#{pr()}</span>}</Show>
          <For each={after()}>
            {(ref) => (
              <span class="board-dep">
                {t("orchestra.board.after")} <span class="board-mono">{ref}</span>
              </span>
            )}
          </For>
          <span class="board-spacer" />
          <Show when={props.issue.stage === "building" || props.issue.stage === "review"}>
            <span>{t("orchestra.board.day", { day: age(props.issue, Date.now()) })}</span>
          </Show>
        </span>
      </button>
    )
  }

  const Row = (props: { issue: Issue }) => {
    const epic = () => (props.issue.epic === null ? undefined : input.epics().get(props.issue.epic))
    return (
      <button
        type="button"
        class="board-row"
        data-ref={props.issue.ref}
        data-stage={props.issue.stage}
        data-changed={input.replay.changed(props.issue.number)}
        data-moved={input.replay.moved(props.issue.number)}
        tabindex={input.tab(props.issue.ref)}
        onClick={() => input.onOpen(props.issue.ref)}
        onKeyDown={(event) => input.onKeyDown(event, props.issue.ref)}
        onFocus={() => input.onFocus(props.issue.ref)}
      >
        <Show when={props.issue.stage === "shipped"}>
          <Ring stage="shipped" />
        </Show>
        <span class="board-row-text">
          <span class="board-row-title" title={props.issue.title}>{props.issue.title}</span>
          <span class="board-row-meta">
            <span class="board-mono">{props.issue.prNumber ? `#${props.issue.prNumber}` : props.issue.ref}</span>
            <Show when={props.issue.stage === "shipped" ? props.issue.seat : epic()}>{(text) => <span>{text()}</span>}</Show>
            <Show when={props.issue.stage === "backlog" && props.issue.estimate}>
              <span class="board-size" aria-label={t("orchestra.board.estimate", { size: (props.issue.estimate ?? "").toUpperCase() })}>
                {(props.issue.estimate ?? "").toUpperCase()}
              </span>
            </Show>
          </span>
        </span>
      </button>
    )
  }

  return { Card, Row }
}
