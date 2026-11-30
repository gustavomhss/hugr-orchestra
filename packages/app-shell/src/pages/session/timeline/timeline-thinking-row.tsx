import { Show } from "solid-js"
import { TextReveal } from "@orchestra/ui/text-reveal"
import { TextShimmer } from "@orchestra/ui/text-shimmer"
import { useLanguage } from "@/context/language"

export function TimelineThinkingRow(props: { reasoningHeading?: string; showReasoningSummaries: boolean }) {
  const language = useLanguage()

  return (
    <div data-slot="session-turn-thinking">
      <TextShimmer text={language.t("ui.sessionTurn.status.thinking")} />
      <Show when={!props.showReasoningSummaries}>
        <TextReveal text={props.reasoningHeading} class="session-turn-thinking-heading" travel={25} duration={700} />
      </Show>
    </div>
  )
}
