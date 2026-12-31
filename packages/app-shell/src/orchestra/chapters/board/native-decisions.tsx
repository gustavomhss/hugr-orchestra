import { createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { credential, refusal } from "./model"
import { type Card, type Snapshot, pendingNativeOwnerQuestion, nativeOwnerDecisionAnswerable } from "./native-model"

type Question = Snapshot["questions"][number]
export type NativeDecisionAction = { board: Snapshot; card: Card; server: ChapterPageProps["server"]; refreshing: boolean; onRefresh: () => void }

export function NativeOwnerQuestion(props: { question: Question; action?: NativeDecisionAction }) {
  const { t } = useLanguage()
  const sdk = useServerSDK()
  const [state, setState] = createStore({ option: "", text: "", busy: false, confirmed: false, problem: "" })
  let active: AbortController | undefined
  const current = () => props.action && nativeOwnerDecisionAnswerable(props.action.board, props.action.card, props.question) ? props.action : undefined
  const identity = () => { const action = current(); return action && JSON.stringify([ServerConnection.key(action.server), action.board.coreProjectID, action.board.project.id, action.card.issue.id, action.card.native?.revision, props.question.id, props.question.status]) }
  const recorded = () => props.question.status === "answered"
  const choice = () => recorded() ? props.question.answerOption ?? "" : state.option
  const text = () => recorded() ? props.question.answerText ?? undefined : state.text.trim() || undefined
  const containsSecret = () => !recorded() && !!credential(state.text)
  const blocked = () => state.busy || state.confirmed || !!current()?.refreshing || !!state.problem
  const submit = async () => {
    const action = current(), scope = identity(), option = choice(), native = action?.card.native
    if (!action || !scope || blocked() || containsSecret() || !props.question.options.some(item => item.id === option) || !native) return
    const { board, card } = action, questionID = props.question.id, expectedRevision = native.revision, note = text()
    const controller = new AbortController(); active = controller
    setState({ busy: true, problem: "" })
    try {
      const result = await sdk().orchestra["server.board"].nativeAnswer({ coreProjectID: board.coreProjectID, projectID: board.project.id, issueID: card.issue.id, questionID, expectedRevision, option, ...(note !== undefined ? { text: note } : {}) }, { signal: controller.signal })
      if (controller.signal.aborted || identity() !== scope) return
      if (result.kind !== "decision-resolved" || result.coreProjectID !== board.coreProjectID || result.projectID !== board.project.id || result.issueID !== card.issue.id || result.questionID !== questionID || result.revision !== expectedRevision + 1 || board.through === null || !Number.isSafeInteger(result.through) || result.through <= board.through || !result.decisionID || !result.eventID) throw Error("Owner decision receipt mismatch")
      setState("confirmed", true)
      action.onRefresh()
    } catch (error) {
      if (!controller.signal.aborted && identity() === scope) setState("problem", refusal(error) ?? t("orchestra.board.native.decisionUnconfirmed"))
    } finally {
      if (active === controller) setState("busy", false)
    }
  }
  onCleanup(() => active?.abort())
  return (
    <section class="native-owner-question">
      <h3>{t(recorded() ? "orchestra.board.native.decisionRecordedPending" : "orchestra.board.ask.title")}</h3>
      <p dir="auto">{props.question.text}</p>
      <form class="native-owner-answer" onSubmit={event => { event.preventDefault(); void submit() }}>
        <ul>
          <For each={props.question.options}>{option => (
            <li>
              <div>
                <Show when={current() && !recorded()} fallback={<b dir="auto">{option.label}</b>}>
                  <label class="native-owner-option"><input type="radio" name={props.question.id} checked={choice() === option.id} disabled={blocked()} onChange={() => setState("option", option.id)} /><b dir="auto">{option.label}</b></label>
                </Show>
                <Show when={option.id === props.question.recommended}>
                  <span class="board-issue-recommendation">{t("orchestra.board.recommended")}</span>
                </Show>
                <Show when={recorded() && option.id === props.question.answerOption}><span class="board-quiet">{t("orchestra.board.native.decisionRecordedChoice")}</span></Show>
              </div>
              <Show when={option.consequence}><p class="board-quiet" dir="auto">{option.consequence}</p></Show>
            </li>
          )}</For>
        </ul>
        <Show when={recorded() && props.question.answerText}><p class="board-quiet" dir="auto">{props.question.answerText}</p></Show>
        <Show when={props.question.costOfWaiting}><p class="board-quiet" dir="auto">{props.question.costOfWaiting}</p></Show>
        <Show when={current()} fallback={<p class="board-quiet">{t("orchestra.board.native.readOnly")}</p>}>
          <Show when={!recorded()}><label>{t("orchestra.board.answer.text")}<textarea class="board-input" rows={2} value={state.text} disabled={blocked()} onInput={event => setState("text", event.currentTarget.value)} /></label></Show>
          <p class="board-quiet">{t("orchestra.board.native.decisionAnswerHint")}</p>
          <Show when={containsSecret()}><p role="alert">{t("orchestra.board.native.decisionSecret")}</p></Show>
          <Show when={state.problem}><p role="alert" dir="auto">{state.problem}</p></Show>
          <div class="native-action-buttons">
            <Show when={state.problem || state.confirmed}><button class="mx-btn primary" type="button" disabled={state.busy || !!current()?.refreshing} onClick={() => { setState("problem", ""); current()?.onRefresh() }}>{t("orchestra.board.native.refresh")}</button></Show>
            <button class="mx-btn" classList={{ primary: !blocked() }} type="submit" disabled={blocked() || !choice() || containsSecret()}>{t(state.busy ? "orchestra.board.native.taskActionWorking" : state.confirmed ? "orchestra.board.native.decisionResolved" : recorded() ? "orchestra.board.native.decisionApplyRecorded" : "orchestra.board.native.decisionAnswer")}</button>
          </div>
        </Show>
      </form>
    </section>
  )
}

export function NativeDecisions(props: { board: Snapshot; cards: readonly Card[]; onOpen: (id: string) => void; actionFor?: (card: Card, question: Question) => NativeDecisionAction | undefined }) {
  const { t } = useLanguage()
  const [selection, setSelection] = createSignal<string>()
  const items = createMemo(() => props.cards.flatMap(card => {
    const question = pendingNativeOwnerQuestion(card, props.board.questions)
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
                    <Show when={entry.question.status === "answered"}><span class="board-held-note">{t("orchestra.board.native.decisionRecordedPending")}</span></Show>
                  </span>
                  <span class="native-workbench-row-meta"><span class="board-id">{entry.card.issue.ref}</span></span>
                </button>
              )}</For>
            </div>
            <div class="native-workbench-reader">
              <Show when={JSON.stringify([props.board.project.id, item().card.issue.id, item().card.native?.revision, item().question.id, item().question.status])} keyed>
                {_key => <NativeOwnerQuestion question={item().question} action={props.actionFor?.(item().card, item().question)} />}
              </Show>
              <button type="button" class="mx-btn" data-native-open-workroom={item().card.issue.id} onClick={() => props.onOpen(item().card.issue.id)}>{t("orchestra.board.native.openWorkroom")}</button>
            </div>
          </div>
        )}
      </Show>
    </section>
  )
}
