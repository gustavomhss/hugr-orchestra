import { For, Show, createEffect, createMemo, on, onMount, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { Ring } from "./parts"
import { Icon } from "@orchestra/ui/icon"
import "./native-flow.css"
import { type Card, type Snapshot, type FlowColumn, flowColumns, flowTitleLane, groupFlowCards, flowCount, laneOf, cardSubstatus, ringStage, isClosed, pendingNativeOwnerQuestion, cardDisplayLane, flowLayout, flowGap, flowWindowStart, flowScrollStart } from "./native-model"

export function NativeCardRow(props: { card: Card; board: Snapshot | undefined; campaign: string | undefined; onOpen: (id: string) => void; overview?: boolean; column?: FlowColumn }) {
  const t = useLanguage().t
  const displayLane = () => cardDisplayLane(props.card)
  return (
    <button
      type="button"
      class="board-card native-card"
      data-native-card-id={props.card.issue.id}
      data-native-column={laneOf(props.card)}
      data-stage={displayLane() ? ringStage(displayLane()!) : undefined}
      onClick={() => props.onOpen(props.card.issue.id)}
    >
      <span class="board-card-top">
        <span class="board-id">{props.card.issue.ref}</span>
        <Show when={displayLane()}>{(lane) => <Ring stage={ringStage(lane())} />}</Show>
      </span>
      <span class="board-card-title">{props.card.issue.title}</span>
      <Show when={cardSubstatus(props.card, props.column)}>
        {(lane) => <span class="native-flow-substatus" data-native-substatus={lane()}>{t(`orchestra.board.native.stage.${lane()}`)}</span>}
      </Show>
      <Show when={props.card.kind === "entry"}>
        <span class="board-quiet">{t("orchestra.board.native.notAdmitted")}</span>
      </Show>
      <Show when={props.card.kind === "legacy"}>
        <span class="board-quiet">{t("orchestra.board.native.legacy")}</span>
      </Show>
      <Show when={props.board?.campaigns?.find(c=>c.activeWPIDs.includes(props.card.issue.id))}>{c=><span class="board-quiet">{props.campaign&&props.campaign!==c().campaignID?t('orchestra.board.native.scopeShared')+': ':''}{c().title}</span>}</Show>
      <Show when={props.card.native?.seat}>
        {(seat) => <span class="board-now">{t("orchestra.board.seat", { seat: seat() })}</span>}
      </Show>
      <Show when={props.card.issue.paused || props.card.issue.holdBeforeMerge}>
        <span class="board-held-note">{t("orchestra.board.paused.plain")}</span>
      </Show>
      <Show when={pendingNativeOwnerQuestion(props.card, props.board?.questions ?? [])}>
        {question => <span class="board-held-note">{t(question().status === "answered" ? "orchestra.board.native.decisionRecordedPending" : "orchestra.board.native.decisionPending")}</span>}
      </Show>
      <Show when={props.card.native?.mandateWaiting}>
        <span class="board-quiet">{t("orchestra.board.native.mandateWaiting")}</span>
      </Show>
      <Show when={laneOf(props.card) === "finished" && !isClosed(props.card)}>
        <span class="board-quiet">{t("orchestra.board.native.closureUnrecorded")}</span>
      </Show>
      <Show when={isClosed(props.card)}>
        <span class="native-accepted">{t("orchestra.board.native.officialClosure")}</span>
      </Show>
    </button>
  )
}

export function NativeKanban(props: { cards: readonly Card[]; stage: FlowColumn; onStage: (lane: FlowColumn) => void; board: Snapshot | undefined; campaign: string | undefined; onOpen: (id: string) => void }) {
  const t = useLanguage().t
  const title = (column: FlowColumn) => t(`orchestra.board.native.stage.${flowTitleLane[column]}`)
  const grouped = createMemo(() => groupFlowCards(props.cards))
  const [state, setState] = createStore({ ...flowLayout(0), first: 0 })
  let container: HTMLDivElement | undefined
  let viewport: HTMLDivElement | undefined

  const visibleLane = (index: number) => index >= state.first && index < state.first + state.visible
  const scrollTo = (first: number) => {
    if (!viewport) return
    const direction = getComputedStyle(viewport).direction === "rtl" ? -1 : 1
    viewport.scrollLeft = direction * first * (state.laneWidth + flowGap)
  }
  const jump = (lane: FlowColumn) => {
    const first = flowWindowStart(flowColumns.indexOf(lane), state.visible)
    setState("first", first)
    props.onStage(lane)
    scrollTo(first)
  }
  const syncScroll = () => {
    if (!viewport || !state.laneWidth) return
    const first = flowScrollStart(viewport.scrollLeft, state.laneWidth, state.visible)
    setState("first", first)
    if (!visibleLane(flowColumns.indexOf(props.stage))) props.onStage(flowColumns[first]!)
  }
  createEffect(on(() => props.stage, column => {
    const index = flowColumns.indexOf(column)
    if (state.laneWidth && viewport?.clientWidth && !visibleLane(index)) {
      const first = flowWindowStart(index, state.visible)
      setState("first", first)
      scrollTo(first)
    }
  }, { defer: true }))
  onMount(() => {
    if (!container) return
    const measure = () => {
      const width = container?.clientWidth ?? 0
      if (!width) return
      const layout = flowLayout(width)
      const selected = flowColumns.indexOf(props.stage)
      if (layout.laneWidth === state.laneWidth && layout.visible === state.visible && visibleLane(selected)) return
      const current = flowWindowStart(state.first, layout.visible)
      const first = selected >= current && selected < current + layout.visible
        ? current : flowWindowStart(selected, layout.visible)
      setState({ ...layout, first })
      scrollTo(first)
    }
    measure()
    const size = new ResizeObserver(measure)
    size.observe(container)
    onCleanup(() => size.disconnect())
  })

  return (
    <div class="native-flow-workbench" data-fit={state.visible === flowColumns.length} ref={container}>
      <div class="native-flow-heading">
        <h2>{t("orchestra.board.native.flow")}</h2>
        <span class="native-flow-range" role="status">{state.visible === 1 ? t("orchestra.board.native.stageSingle", { stage: String(state.first + 1), total: String(flowColumns.length) }) : t("orchestra.board.native.stageRange", { first: String(state.first + 1), last: String(state.first + state.visible), total: String(flowColumns.length) })}</span>
      </div>
      <nav class="native-flow-index" aria-label={t("orchestra.board.native.jump")}>
        <For each={flowColumns}>{(lane, index) => (
          <button type="button" data-native-stage-index={lane} data-visible={visibleLane(index())}
            aria-current={props.stage === lane ? "true" : undefined}
            onClick={() => jump(lane)}>
            <span class="native-flow-index-number">{flowCount(lane, grouped()[lane])}</span>
            <span>{title(lane)}</span>
          </button>
        )}</For>
      </nav>
      <div class="native-flow-navigation">
        <button type="button" class="mx-btn native-flow-step" aria-label={t("orchestra.board.native.previousStages")} disabled={state.first === 0} onClick={() => jump(flowColumns[state.first - 1]!)}><Icon name="arrow-left" size="small" /></button>
        <label class="native-stage-picker">
          <span class="native-stage-picker-label">{t("orchestra.board.native.jump")}</span>
          <select value={props.stage} onChange={event => {
            const lane = flowColumns.find(item => item === event.currentTarget.value)
            if (lane) jump(lane)
          }}>
            <For each={flowColumns}>{lane => <option value={lane}>{title(lane)}</option>}</For>
          </select>
        </label>
        <button type="button" class="mx-btn native-flow-step" aria-label={t("orchestra.board.native.nextStages")} disabled={state.first + state.visible === flowColumns.length} onClick={() => jump(flowColumns[state.first + 1]!)}><Icon name="arrow-right" size="small" /></button>
      </div>
      <div class="native-flow-scroll" ref={viewport} tabindex={0} aria-label={t("orchestra.board.grid")} onScroll={syncScroll}
        style={{ "--native-lane": state.laneWidth ? `${state.laneWidth}px` : "180px", "--native-window": state.windowWidth ? `${state.windowWidth}px` : "100%", "--native-gap": `${flowGap}px` }}>
        <div class="native-flow-track">
          <For each={flowColumns}>{lane => {
            const members = () => grouped()[lane]
            return (
              <section class="board-col native-flow-lane" data-native-lane={lane} data-active={props.stage === lane} aria-label={title(lane)}>
                <header class="board-col-head">
                  <Show when={lane !== "done"}><Ring stage={ringStage(flowTitleLane[lane])} /></Show>
                  <b>{title(lane)}</b>
                  <span class="board-count">{flowCount(lane, members())}</span>
                </header>
                <div class="board-list">
                  <For each={members()} fallback={<p class="board-quiet board-col-empty">{t("orchestra.board.col.empty")}</p>}>
                    {card => <NativeCardRow card={card} board={props.board} campaign={props.campaign} column={lane} onOpen={props.onOpen} />}
                  </For>
                </div>
              </section>
            )
          }}</For>
        </div>
      </div>
    </div>
  )
}
