import { For, Show, onMount, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { Ring } from "./parts"
import "./native-flow.css"
import { type Card, type Snapshot, type Lane, lanes, laneOf, ringStage, isClosed, hasOpenOwnerDecision, cardDisplayLane, flowLayout, flowGap, flowWindowStart, flowScrollStart } from "./native-model"

export function NativeCardRow(props: { card: Card; board: Snapshot | undefined; campaign: string | undefined; onOpen: (id: string) => void; overview?: boolean }) {
  const t = useLanguage().t
  const displayLane = () => cardDisplayLane(props.card)
  return (
    <button
      type="button"
      class="board-card native-card"
      data-native-card-id={props.card.issue.id}
      data-stage={displayLane() ? ringStage(displayLane()!) : undefined}
      onClick={() => props.onOpen(props.card.issue.id)}
    >
      <span class="board-card-top">
        <span class="board-id">{props.card.issue.ref}</span>
        <Show when={displayLane()}>{(lane) => <Ring stage={ringStage(lane())} />}</Show>
      </span>
      <span class="board-card-title">{props.card.issue.title}</span>
      <Show when={props.overview && props.card.kind === "native" && laneOf(props.card) !== "finished" && laneOf(props.card)}>
        {(lane) => <span class="board-quiet">{t(`orchestra.board.native.stage.${lane()}`)}</span>}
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
      <Show when={hasOpenOwnerDecision(props.card, props.board?.questions ?? [])}>
        <span class="board-held-note">{t("orchestra.board.native.decisionPending")}</span>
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

export function NativeKanban(props: { cards: readonly Card[]; stage: Lane; onStage: (lane: Lane) => void; board: Snapshot | undefined; campaign: string | undefined; onOpen: (id: string) => void }) {
  const t = useLanguage().t
  const title = (lane: Lane) => t(`orchestra.board.native.stage.${lane}`)
  const [state, setState] = createStore({ ...flowLayout(0), first: 0 })
  let container: HTMLDivElement | undefined
  let viewport: HTMLDivElement | undefined

  const visibleLane = (index: number) => index >= state.first && index < state.first + state.visible
  const scrollTo = (first: number) => {
    if (!viewport) return
    const direction = getComputedStyle(viewport).direction === "rtl" ? -1 : 1
    viewport.scrollLeft = direction * first * (state.laneWidth + flowGap)
  }
  const jump = (lane: Lane) => {
    const first = flowWindowStart(lanes.indexOf(lane), state.visible)
    setState("first", first)
    props.onStage(lane)
    scrollTo(first)
  }
  const syncScroll = () => {
    if (!viewport || !state.laneWidth) return
    const first = flowScrollStart(viewport.scrollLeft, state.laneWidth, state.visible)
    setState("first", first)
    if (!visibleLane(lanes.indexOf(props.stage))) props.onStage(lanes[first]!)
  }
  onMount(() => {
    if (!container) return
    const measure = () => {
      const width = container?.clientWidth ?? 0
      if (!width) return
      const layout = flowLayout(width)
      if (layout.laneWidth === state.laneWidth && layout.visible === state.visible) return
      const selected = lanes.indexOf(props.stage)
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
    <div class="native-flow-workbench" ref={container}>
      <div class="native-flow-heading">
        <h2>{t("orchestra.board.native.flow")}</h2>
        <span class="native-flow-range" role="status">{t("orchestra.board.native.stageRange", { first: String(state.first + 1), last: String(state.first + state.visible), total: String(lanes.length) })}</span>
      </div>
      <nav class="native-flow-index" aria-label={t("orchestra.board.native.jump")}>
        <For each={lanes}>{(lane, index) => (
          <button type="button" data-native-stage-index={lane} data-visible={visibleLane(index())}
            aria-current={props.stage === lane ? "true" : undefined}
            onClick={() => jump(lane)}>
            <span class="native-flow-index-number">{props.cards.filter(card => laneOf(card) === lane && (lane !== "finished" || isClosed(card))).length}</span>
            <span>{title(lane)}</span>
          </button>
        )}</For>
      </nav>
      <div class="native-flow-navigation">
        <button type="button" class="mx-btn" disabled={state.first === 0} onClick={() => jump(lanes[state.first - 1]!)}>{t("orchestra.board.native.previousStages")}</button>
        <label class="native-stage-picker">
          {t("orchestra.board.native.jump")}
          <select value={props.stage} onChange={event => {
            const lane = lanes.find(item => item === event.currentTarget.value)
            if (lane) jump(lane)
          }}>
            <For each={lanes}>{lane => <option value={lane}>{title(lane)}</option>}</For>
          </select>
        </label>
        <button type="button" class="mx-btn" disabled={state.first + state.visible === lanes.length} onClick={() => jump(lanes[state.first + 1]!)}>{t("orchestra.board.native.nextStages")}</button>
      </div>
      <div class="native-flow-scroll" ref={viewport} tabindex={0} aria-label={t("orchestra.board.grid")} onScroll={syncScroll}
        style={{ "--native-lane": state.laneWidth ? `${state.laneWidth}px` : "228px", "--native-window": state.windowWidth ? `${state.windowWidth}px` : "100%", "--native-gap": `${flowGap}px` }}>
        <div class="native-flow-track">
          <For each={lanes}>{lane => {
            const members = () => props.cards.filter(card => laneOf(card) === lane)
            return (
              <section class="board-col native-flow-lane" data-native-lane={lane} data-active={props.stage === lane} aria-label={title(lane)}>
                <header class="board-col-head">
                  <Show when={lane !== "finished"}><Ring stage={ringStage(lane)} /></Show>
                  <b>{title(lane)}</b>
                  <span class="board-count">{lane === "finished" ? members().filter(isClosed).length : members().length}</span>
                </header>
                <div class="board-list">
                  <For each={members()} fallback={<p class="board-quiet board-col-empty">{t("orchestra.board.col.empty")}</p>}>
                    {card => <NativeCardRow card={card} board={props.board} campaign={props.campaign} onOpen={props.onOpen} />}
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
