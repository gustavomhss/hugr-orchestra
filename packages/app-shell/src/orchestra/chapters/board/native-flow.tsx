import { For, Show, onMount, onCleanup } from "solid-js"
import { useLanguage } from "@/context/language"
import { Ring } from "./parts"
import { type Card, type Snapshot, type Lane, lanes, laneOf, ringStage, isClosed, hasOpenOwnerDecision } from "./native-model"

export function NativeCardRow(props: { card: Card; board: Snapshot | undefined; campaign: string | undefined; onOpen: (id: string) => void; overview?: boolean }) {
  const t = useLanguage().t
  const displayLane = () => props.overview && laneOf(props.card) === "finished" && !isClosed(props.card) ? undefined : laneOf(props.card)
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
      <Show when={props.overview ? hasOpenOwnerDecision(props.card, props.board?.questions ?? []) : props.card.native?.decisionID}>
        <span class="board-held-note">{t("orchestra.board.native.decisionPending")}</span>
      </Show>
      <Show when={props.card.native?.mandateWaiting}>
        <span class="board-quiet">{t("orchestra.board.native.mandateWaiting")}</span>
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

    let viewport: HTMLDivElement | undefined
    let track: HTMLDivElement | undefined
    onMount(() => {
      if (!viewport) return
      const size = new ResizeObserver(() => {
        const width = viewport?.clientWidth ?? 0
        if (!width) return
        const visible = Math.max(1, Math.min(8, Math.floor((width + 8) / 182)))
        viewport?.style.setProperty("--native-lane", `${(width - 8 * (visible - 1)) / visible}px`)
        viewport?.style.setProperty("--native-visible", String(visible))
      })
      size.observe(viewport)
      onCleanup(() => size.disconnect())
    })
    const jump = (lane: Lane) => {
      props.onStage(lane)
      const target = track?.querySelector<HTMLElement>(`[data-native-lane="${lane}"]`)
      if (target && viewport && track) viewport.scrollLeft = target.offsetLeft - track.offsetLeft
    }
    return (
      <>
        <div class="native-board-tools">
          <h2>{t("orchestra.board.native.flow")}</h2>
          <label class="native-stage-picker">
            {t("orchestra.board.native.jump")}
            <select
              value={props.stage}
              onChange={(event) => {
                const lane = lanes.find((item) => item === event.currentTarget.value)
                if (lane) jump(lane)
              }}
            >
              <For each={lanes}>{(lane) => <option value={lane}>{title(lane)}</option>}</For>
            </select>
          </label>
        </div>
        <div class="native-flow-scroll" ref={viewport} tabindex={0} aria-label={t("orchestra.board.grid")}>
          <div class="native-flow-track" ref={track}>
            <For each={lanes}>
              {(lane) => {
                const members = () => props.cards.filter((card) => laneOf(card) === lane)
                return (
                  <section
                    class="board-col native-flow-lane"
                    data-native-lane={lane}
                    data-active={props.stage === lane}
                    aria-label={title(lane)}
                  >
                    <header class="board-col-head">
                      <Ring stage={ringStage(lane)} />
                      <b>{title(lane)}</b>
                      <span class="board-count">{members().length}</span>
                    </header>
                    <div class="board-list">
                      <For
                        each={members()}
                        fallback={<p class="board-quiet board-col-empty">{t("orchestra.board.col.empty")}</p>}
                      >
                        {(card) => <NativeCardRow card={card} board={props.board} campaign={props.campaign} onOpen={props.onOpen} />}
                      </For>
                    </div>
                  </section>
                )
              }}
            </For>
          </div>
        </div>
      </>
    )
  }
