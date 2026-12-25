import { For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useAtlasWords } from "../kit/chips"
import type { AtlasHostDraft } from "./host-execution-state"

/** Render the existing host refusal and recovery guidance without changing intent. */
export function AtlasHostFailure(props: {
  error: string
  reason: string
  details: readonly string[]
  draft?: AtlasHostDraft
  ownership: boolean
}) {
  const language = useLanguage()
  const words = useAtlasWords()
  const reason = () => props.reason || props.draft?.receipt?.reason
  const translated = (value: string) => {
    if (value === "origin-payload-over-budget") return language.t("orchestra.atlas.host.originBudgetRefused")
    if (value === "origin-model-capacity-unavailable" || value === "origin-model-variant-requires-selection")
      return language.t("orchestra.atlas.host.originModelUnavailable")
    if (value === "origin-model-intent-unavailable" || value === "origin-model-intent-mismatch" || value === "origin-model-evidence-changed")
      return language.t("orchestra.atlas.host.originModelIntentChanged")
    if (value === "origin-destination-changed") return language.t("orchestra.atlas.host.originDestinationChanged")
    return words.refusal(value)
  }
  const budgetDetail = () => {
    if (reason() !== "origin-payload-over-budget") return
    const needed = /^prompt-bytes:([0-9]+)$/.exec(props.details[0] ?? "")
    const maximum = /^max-prompt-bytes:([0-9]+)$/.exec(props.details[1] ?? "")
    if (needed && maximum) return language.t("orchestra.atlas.host.originBudgetDetail", { needed: needed[1]!, maximum: maximum[1]! })
  }
  return (
    <Show when={props.error || props.draft?.receipt?.state === "blocked"}>
      <div class="ath-error" role="alert">
        <p>
          {props.draft?.rejection
            ? language.t("orchestra.atlas.host.requestRefused")
            : props.error || language.t("orchestra.atlas.host.blockedReceipt")}
        </p>
        <Show when={reason()}>
          {(value) => (
            <div class="ath-error-reason">
              <strong>{language.t("orchestra.atlas.host.reason")}</strong>
              <Show when={translated(value()) !== value()}>
                <p>{translated(value())}</p>
              </Show>
              <code>{value()}</code>
              <Show when={translated(value()) === value()}>
                <p class="ath-reason-translation">{language.t("orchestra.atlas.host.untranslatedReason")}</p>
              </Show>
            </div>
          )}
        </Show>
        <Show when={budgetDetail() ?? props.details[0]}>
          <p class="ath-error-detail">{budgetDetail() ?? props.details[0]}</p>
        </Show>
        <Show when={props.draft?.rejection}>
          <p class="ath-recovery-note">
            {language.t(props.ownership ? "orchestra.atlas.host.retryReviewFiles" : "orchestra.atlas.host.retryReview")}
          </p>
        </Show>
        <Show when={props.draft?.receipt?.state === "blocked"}>
          <p class="ath-recovery-note">{language.t("orchestra.atlas.host.blockedRecovery")}</p>
        </Show>
        <Show when={props.details.length > 1 && !budgetDetail()}>
          <details>
            <summary>{language.t("orchestra.atlas.host.reasonDetails")}</summary>
            <For each={props.details.slice(1)}>{(detail) => <p>{detail}</p>}</For>
          </details>
        </Show>
      </div>
    </Show>
  )
}
