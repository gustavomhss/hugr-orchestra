import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { type Card, type Snapshot, hasOpenOwnerDecision } from "./native-model"

type Question = Snapshot["questions"][number]

export function NativeOwnerQuestion(props: { question: Question }) {
  const { t } = useLanguage()
  return (
    <section class="native-owner-question">
      <h3>{t("orchestra.board.ask.title")}</h3>
      <p dir="auto">{props.question.text}</p>
      <ul>
        <For each={props.question.options}>{option => (
          <li>
            <div>
              <b dir="auto">{option.label}</b>
              <Show when={option.id === props.question.recommended}>
                <span class="board-issue-recommendation">{t("orchestra.board.recommended")}</span>
              </Show>
            </div>
            <Show when={option.consequence}><p class="board-quiet" dir="auto">{option.consequence}</p></Show>
          </li>
        )}</For>
      </ul>
      <Show when={props.question.costOfWaiting}><p class="board-quiet" dir="auto">{props.question.costOfWaiting}</p></Show>
      <p class="board-quiet">{t("orchestra.board.native.readOnly")}</p>
    </section>
  )
}

export function NativeDecisions(props: { board: Snapshot; cards: readonly Card[]; onOpen: (id: string) => void }) {
  const { t } = useLanguage()
  const [selection, setSelection] = createSignal<string>()
  const items = createMemo(() => props.cards.flatMap(card => {
    if (!hasOpenOwnerDecision(card, props.board.questions ?? [])) return []
    const question = props.board.questions?.find(q => q.status === "open" && q.id === card.native?.decisionID)
    return question ? [{ card, question }] : []
  }))
  const selected = () => items().find(item => item.question.id === selection()) ?? items()[0]
  return (
    <section class="native-section" aria-label={t("orchestra.board.native.view.decisions")}>
      <h2>{t("orchestra.board.native.view.decisions")}</h2>
      <Show when={selected()} fallback={<p class="board-quiet">{t("orchestra.board.native.noNativeDecisions")}</p>}>
        {item => (
          <div class="native-decisions-workbench">
            <div class="native-workbench-list">
              <header class="native-workbench-head"><h3>{t("orchestra.board.ask.title")}</h3><span class="board-count">{items().length}</span></header>
              <For each={items()}>{entry => (
                <button type="button" class="native-workbench-row" data-native-card-id={entry.card.issue.id}
                  data-attention="true" aria-pressed={item().question.id === entry.question.id} onClick={() => setSelection(entry.question.id)}>
                  <span class="native-workbench-identity">
                    <b dir="auto">{entry.card.issue.title}</b>
                    <span class="board-quiet" dir="auto">{entry.question.text}</span>
                  </span>
                  <span class="native-workbench-row-meta"><span class="board-id">{entry.card.issue.ref}</span></span>
                </button>
              )}</For>
            </div>
            <div class="native-workbench-reader">
              <NativeOwnerQuestion question={item().question} />
              <button type="button" class="mx-btn" data-native-open-workroom={item().card.issue.id} onClick={() => props.onOpen(item().card.issue.id)}>{t("orchestra.board.native.openWorkroom")}</button>
            </div>
          </div>
        )}
      </Show>
    </section>
  )
}
