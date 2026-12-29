import { For, Show, Switch, Match } from "solid-js"
import { useLanguage } from "@/context/language"
import type { Card, Journal, Entry, VerifiedPlan, Lane } from "./native-model"

export default function NativeJournalRows(props: {
  kind?: Card["kind"]
  failed: boolean
  current: Journal | undefined
  entries: readonly Entry[]
  verifiedPlan?: VerifiedPlan
  moreFailed: boolean
  next: number | null
  busy: boolean
  filter: (entry: Entry) => boolean
  retry: () => void
  loadMore: () => void
}) {
  const t = useLanguage().t
  const title = (lane: Lane) => t(`orchestra.board.native.stage.${lane}`)
  return (
    <Switch>
      <Match when={props.kind !== "native"}>
        <p class="board-quiet">{t("orchestra.board.native.noJournal")}</p>
      </Match>
      <Match when={props.failed}>
        <p role="alert">{t("orchestra.board.issueFailed")}</p>
        <button class="mx-btn" onClick={props.retry}>
          {t("orchestra.board.retry")}
        </button>
      </Match>
      <Match when={!props.current}>
        <p role="status">{t("orchestra.board.loading")}</p>
      </Match>
      <Match when={props.current}>
        <div class="native-journal">
          <For
            each={props.entries.filter(props.filter)}
            fallback={<p class="board-quiet">{t("orchestra.board.native.noEntries")}</p>}
          >
            {(entry) => (
              <article class="native-journal-row" data-native-event-id={entry.id}>
                <div class="native-journal-meta">
                  <b>{t(`orchestra.board.native.event.${entry.kind}`)}</b>
                  <span class="board-quiet">
                    #{entry.seq} · {entry.actor.seat ?? entry.actor.kind}
                  </span>
                </div>
                <Show when={entry.taskID}>{id=><p class="board-id">{props.verifiedPlan?.tasks?.find(t=>t.id===id())?.title??id()}</p>}</Show>
                <Show when={entry.from !== entry.to}>
                  <p>
                    {entry.from ? title(entry.from) + " → " : ""}
                    {title(entry.to)}
                  </p>
                </Show>
                <Show when={entry.assessmentVerdict}>{verdict=><p>{t(`orchestra.board.native.assessment.${verdict()}`)}</p>}</Show>
                <Show when={entry.outcome}>
                  {(outcome) => <p>{t(`orchestra.board.native.outcome.${outcome()}`)}</p>}
                </Show>
                <Show when={entry.text}>{(text) => <p class="native-text">{text()}</p>}</Show>
                <Show when={entry.receiptRef}>
                  {(ref) => (
                    <p class="native-text">
                      <b>{t("orchestra.board.native.ref.receipt")}</b> <code>{ref()}</code>
                    </p>
                  )}
                </Show>
                <Show when={entry.candidateRef}>
                  {(ref) => (
                    <p class="native-text">
                      <b>{t("orchestra.board.native.ref.candidate")}</b> <code>{ref()}</code>
                    </p>
                  )}
                </Show>
              </article>
            )}
          </For>
          <Show when={props.moreFailed}>
            <p role="alert">{t("orchestra.board.issueFailed")}</p>
          </Show>
          <Show when={props.next !== null}>
            <button type="button" class="mx-btn" disabled={props.busy} onClick={props.loadMore}>
              {t("orchestra.board.native.more")}
            </button>
          </Show>
        </div>
      </Match>
    </Switch>
  )
}
