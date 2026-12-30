import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { VerifiedPlan } from "./native-model"

/** Environmental/verification HOLD is not an owner question. The caller has
 * already validated this plan against the selected project's exact checkpoint. */
export function NativePlanNotice(props: { plan: VerifiedPlan }) {
  const t = useLanguage().t
  return (
    <Show when={props.plan.review.status === "blocked"}>
      <section class="native-plan-notice" data-native-plan-blocked>
        <b>{t("orchestra.board.native.planReview.blocked")}</b>
        <Show when={props.plan.review.blockers[0]}>{blocker => <p dir="auto">{blocker().reason}</p>}</Show>
        <Show when={props.plan.review.blockers.length > 1}>
          <span class="board-quiet">{t("orchestra.board.native.planBlockers")} · {props.plan.review.blockers.length}</span>
        </Show>
      </section>
    </Show>
  )
}
