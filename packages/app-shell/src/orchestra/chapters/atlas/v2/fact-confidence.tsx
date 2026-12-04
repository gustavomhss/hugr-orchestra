import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"

// These native authoring codes describe the record's form or lifecycle. Tier, freshness,
// and proof are separate fields; even an ADVISORY record can carry a proven seal.
const AUTHORING = {
  ADVISORY: "orchestra.atlas.workspace.factAuthoringAdvisory",
  PREDICATED: "orchestra.atlas.workspace.factAuthoringPredicated",
  RELATED: "orchestra.atlas.workspace.factAuthoringRelated",
  NEGATED: "orchestra.atlas.workspace.factAuthoringNegated",
  TRANSITIONED: "orchestra.atlas.workspace.factAuthoringTransitioned",
  PROVEN: "orchestra.atlas.workspace.factAuthoringProven",
  SUPERSEDED: "orchestra.atlas.workspace.factAuthoringSuperseded",
} as const

export function FactConfidence(props: { fact: AtlasFact; compact?: boolean }) {
  const language = useLanguage()
  const authority = () => props.fact.tier === "T0"
    ? "orchestra.atlas.workspace.factAuthorityCore"
    : props.fact.tier === "T1"
      ? "orchestra.atlas.workspace.factAuthorityRule"
      : props.fact.tier === "T2"
        ? "orchestra.atlas.workspace.factAuthoritySuggestion"
        : "orchestra.atlas.v2.fact.authorityUnknown"
  const authoring = () => {
    const code = props.fact.authoring
    if (!code) return "orchestra.atlas.workspace.unknown"
    return Object.hasOwn(AUTHORING, code)
      ? AUTHORING[code as keyof typeof AUTHORING]
      : "orchestra.atlas.workspace.factAuthoringUnknown"
  }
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
          <strong>{language.t(authoring())}</strong>
          <Show when={props.fact.authoring}>
            {(code) => <code class="atv-fact-authoring-code">{code()}</code>}
          </Show>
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
