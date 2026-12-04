import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"

export function FactConfidence(props: { fact: AtlasFact; compact?: boolean }) {
  const language = useLanguage()
  const authority = () => props.fact.tier === "T0"
    ? "orchestra.atlas.workspace.factAuthorityCore"
    : props.fact.tier === "T1"
      ? "orchestra.atlas.workspace.factAuthorityRule"
      : props.fact.tier === "T2"
        ? "orchestra.atlas.workspace.factAuthoritySuggestion"
        : "orchestra.atlas.v2.fact.authorityUnknown"
  const freshness = () => {
    if (props.fact.drift || props.fact.storedFreshness === "STALE" || props.fact.storedFreshness === "DRIFTED")
      return "orchestra.atlas.kit.state.drifted"
    return props.fact.storedFreshness === "FRESH"
      ? "orchestra.atlas.kit.state.fresh"
      : "orchestra.atlas.workspace.unknown"
  }
  return (
    <span class="atv-fact-confidence" data-compact={props.compact ? "true" : undefined}>
      <Show when={!props.compact}>
        <span>
          <small>{language.t("orchestra.atlas.knowledge.authority")}</small>
          <strong>{language.t(authority())}</strong>
        </span>
        <span>
          <small>{language.t("orchestra.atlas.knowledge.authoring")}</small>
          <strong>{props.fact.authoring || language.t("orchestra.atlas.workspace.unknown")}</strong>
        </span>
      </Show>
      <span>
        <small>{language.t("orchestra.atlas.workspace.factFreshness")}</small>
        <strong>{language.t(freshness())}</strong>
      </span>
      <span>
        <small>{language.t("orchestra.atlas.knowledge.proof")}</small>
        <strong>{language.t(props.fact.seal === "proven" ? "orchestra.atlas.knowledge.proofRecorded" : "orchestra.atlas.knowledge.noProof")}</strong>
      </span>
    </span>
  )
}
