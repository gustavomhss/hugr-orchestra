import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { Ring } from "./parts"
import { NativePlanNotice } from "./native-plan-notice"
import { type Card, type Snapshot, type VerifiedPlan, groupNativeOverview, hasOpenOwnerDecision, isClosed, laneOf, ringStage, nativeTaskStatus, activeTaskReviewBlockers } from "./native-model"

export function NativeOverview(props: {
  board: Snapshot
  cards: readonly Card[]
  visible: boolean
  preview: Card | undefined
  onPreview: (id: string | undefined) => void
  onOpen: (id: string) => void
  onExecution: () => void
  plan: VerifiedPlan | undefined
  planLoading: boolean
  planFailed: boolean
  planUnavailable: boolean
  onRetryPlan: () => void
}) {
  const { t } = useLanguage()
  const groups = createMemo(() => groupNativeOverview(props.cards, props.board.questions ?? []))
  const total = () => props.cards.length - groups().legacy.length
  const [wide, setWide] = createSignal(false)
  let pane: HTMLDivElement | undefined
  onMount(() => {
    if (!pane) return
    const measure = () => {
      if (props.visible) setWide((pane?.clientWidth ?? 0) >= 928)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pane)
    onCleanup(() => observer.disconnect())
  })
  createEffect(() => {
    if (!props.visible) return
    if (!wide()) {
      if (props.preview) props.onPreview(undefined)
      return
    }
    if (props.preview && props.preview.kind !== "legacy" && props.cards.some((card) => card.issue.id === props.preview?.issue.id)) return
    const initial = groups().flow[0] ?? groups().needsYou[0] ?? groups().entry[0] ?? groups().closed[0]
    props.onPreview(initial?.issue.id)
  })
  const select = (card: Card) => wide() ? props.onPreview(card.issue.id) : props.onOpen(card.issue.id)
  const sections = [
    { key: "needsYou", title: "orchestra.board.ask.title" },
    { key: "flow", title: "orchestra.board.native.otherDelivery" },
    { key: "entry", title: "orchestra.board.native.stage.entry" },
    { key: "closed", title: "orchestra.board.native.officialClosure" },
  ] as const

  return (
    <section class="native-overview-workbench" aria-label={t("orchestra.board.native.view.overview")}>
      <div class="native-project-summary native-overview-progress">
        <div data-tone={groups().needsYou.length ? "attention" : undefined}>
          <b>{groups().needsYou.length}</b>
          <span>{t("orchestra.board.native.attentionSubset")}</span>
        </div>
        <div>
          <b>{groups().needsYou.length + groups().flow.length}</b>
          <span>{t("orchestra.board.native.inDelivery")}</span>
        </div>
        <div>
          <b>{groups().entry.length}</b>
          <span>{t("orchestra.board.native.stage.entry")}</span>
        </div>
        <div data-tone={groups().closed.length ? "closed" : undefined}>
          <b aria-label={t("orchestra.board.native.closedCount", { closed: String(groups().closed.length), total: String(total()) })}>{groups().closed.length} / {total()}</b>
          <span>{t("orchestra.board.native.officialClosure")}</span>
        </div>
      </div>
      <div class="native-workbench" ref={pane} data-wide={wide()} data-has-preview={!!props.preview}>
        <div class="native-workbench-list">
          <header class="native-workbench-head">
            <h2>{t("orchestra.board.native.workPackages")}</h2>
            <span class="board-quiet">{total()}</span>
          </header>
          <Show when={total()} fallback={<p class="board-quiet">{t("orchestra.board.native.emptyWork")}</p>}>
            <For each={sections}>
              {(group) => (
                <Show when={groups()[group.key].length}>
                  <section class="native-workbench-group native-overview-group">
                    <h3>{t(group.title)} <span class="board-count">{groups()[group.key].length}</span></h3>
                    <div class="native-workbench-rows">
                      <For each={groups()[group.key]}>
                        {(card) => {
                          const question = () => hasOpenOwnerDecision(card, props.board.questions ?? [])
                            ? props.board.questions?.find((question) => question.id === card.native?.decisionID && question.status === "open")
                            : undefined
                          const lane = () => laneOf(card)
                          return (
                            <button
                              type="button"
                              class="native-workbench-row"
                              data-native-card-id={card.issue.id}
                              data-attention={!!question()}
                              aria-pressed={wide() ? props.preview?.issue.id === card.issue.id : undefined}
                              onClick={() => select(card)}
                            >
                              <span class="native-workbench-identity">
                                <Show when={lane() && (lane() !== "finished" || isClosed(card))}><Ring stage={ringStage(lane()!)} /></Show>
                                <span class="native-workbench-row-text">
                                  <b dir="auto">{card.issue.title}</b>
                                  <Show when={question()}>{q => <span class="board-quiet" dir="auto">{q().text}</span>}</Show>
                                  <Show when={!question() && card.kind === "entry"}><span class="board-quiet">{t("orchestra.board.native.notAdmitted")}</span></Show>
                                  <Show when={card.issue.paused || card.issue.holdBeforeMerge}><span class="board-held-note">{t("orchestra.board.paused.plain")}</span></Show>
                                  <Show when={card.native?.mandateWaiting}><span class="board-quiet">{t("orchestra.board.native.mandateWaiting")}</span></Show>
                                </span>
                              </span>
                              <span class="native-workbench-row-meta">
                                <span class="board-id">{card.issue.ref}</span>
                                <Show when={isClosed(card)} fallback={
                                  <Show when={lane()}>{stage => <span class="board-quiet">{stage() === "finished" ? t("orchestra.board.native.closureUnrecorded") : t(`orchestra.board.native.stage.${stage()}`)}</span>}</Show>
                                }><span class="native-accepted">{t("orchestra.board.native.officialClosure")}</span></Show>
                                <Show when={card.native?.seat}>{seat => <span class="board-now">{t("orchestra.board.seat", { seat: seat() })}</span>}</Show>
                              </span>
                            </button>
                          )
                        }}
                      </For>
                    </div>
                  </section>
                </Show>
              )}
            </For>
            <button type="button" class="mx-btn" onClick={props.onExecution}>{t("orchestra.board.native.view.execution")}</button>
          </Show>
        </div>
        <Show when={wide() && props.preview}>
          {card => (
            <aside class="native-workbench-reader" aria-label={t("orchestra.board.native.workPackages")}>
              <header class="native-workbench-head">
                <span class="board-quiet">{t("orchestra.board.native.workPackages")}</span><span class="board-id">{card().issue.ref}</span>
              </header>
              <h3 dir="auto">{card().issue.title}</h3>
              <Show when={laneOf(card())}>{lane => <span class="board-quiet">{lane() === "finished" && !isClosed(card()) ? t("orchestra.board.native.closureUnrecorded") : t(`orchestra.board.native.stage.${lane()}`)}</span>}</Show>
              <Show when={card().native?.seat}>{seat => <span class="board-now">{t("orchestra.board.seat", { seat: seat() })}</span>}</Show>
              <Show when={hasOpenOwnerDecision(card(), props.board.questions ?? []) && props.board.questions?.find(q => q.id === card().native?.decisionID && q.status === "open")}>
                {question => <div class="native-workbench-attention"><b class="board-held-note">{t("orchestra.board.ask.title")}</b><p dir="auto">{question().text}</p></div>}
              </Show>
              <p class="native-text" dir="auto">{card().issue.body || t("orchestra.board.workspace.unknown")}</p>
              <Show when={card().native?.planRef}>
                <Show when={props.planFailed}><p role="alert">{t("orchestra.board.native.planUnavailable")}</p><button type="button" class="mx-btn" onClick={props.onRetryPlan}>{t("orchestra.board.retry")}</button></Show>
                <Show when={props.planUnavailable && !props.planFailed}><p class="board-quiet">{t("orchestra.board.native.planUnavailable")}</p></Show>
                <Show when={props.planLoading && !props.planFailed}><p role="status" class="board-quiet">{t("orchestra.board.loading")}</p></Show>
                <Show when={props.plan}>{plan => <NativePlanNotice plan={plan()} />}</Show>
                <Show when={props.plan?.tasks?.length ? props.plan.tasks : undefined}>
                  {tasks => (
                    <section class="native-workbench-preview-tasks">
                      <h4>{t("orchestra.board.native.tasks")}</h4>
                      <For each={tasks()}>{task => (
                        <div>
                          <b dir="auto">{task.title}</b>
                          <span class="native-task-summary-status" data-tone={nativeTaskStatus(task).tone}>{t(nativeTaskStatus(task).label)}</span>
                          <Show when={activeTaskReviewBlockers(task)?.[0]}>
                            {blocker => <span class="native-task-blocker" dir="auto">{blocker().reason}</span>}
                          </Show>
                        </div>
                      )}</For>
                    </section>
                  )}
                </Show>
              </Show>
              <button type="button" class="mx-btn" data-native-open-workroom={card().issue.id} onClick={() => props.onOpen(card().issue.id)}>
                {t("orchestra.board.native.openWorkroom")}
              </button>
            </aside>
          )}
        </Show>
      </div>
    </section>
  )
}
