import { For, Switch, Match } from "solid-js"
import type { AtlasImpactInclusion, AtlasImpactReport, AtlasImpactWitness } from "@orchestra/schema/atlas-impact"
import { useLanguage } from "@/context/language"

export function ImpactRevisionWitness(props: {
  witness: Exclude<AtlasImpactWitness, { kind: "orientation" | "delivery" }>
  report: AtlasImpactReport
  revisionSide: AtlasImpactInclusion["revisionSide"]
}) {
  const language = useLanguage()
  return (
    <Switch>
      <Match when={props.witness.kind === "path" && props.witness}>
        {(witness) => (
          <>
            <p>{language.t("orchestra.atlas.impact.pathDirection")}</p>
            <ol class="ati-path">
              <For each={witness().nodes}>
                {(id) => (
                  <li>
                    <code>{id}</code>
                  </li>
                )}
              </For>
            </ol>
          </>
        )}
      </Match>
      <Match when={props.witness.kind === "delta" && props.witness}>
        {(witness) => (
          <>
            <p>{language.t(`orchestra.atlas.impact.change.${witness().change}`)}</p>
            <dl>
              <dt>{language.t("orchestra.atlas.impact.base")}</dt>
              <dd>
                <code>{witness().before?.slice(0, 14) ?? "∅"}</code>
              </dd>
              <dt>{language.t("orchestra.atlas.impact.head")}</dt>
              <dd>
                <code>{witness().after?.slice(0, 14) ?? "∅"}</code>
              </dd>
            </dl>
            <For each={witness().relationChanges}>
              {(relation) => (
                <p>
                  <span>{relation.change === "added" ? "+" : "−"}</span>{" "}
                  <span>{language.t(`orchestra.atlas.impact.${relation.revisionSide}`)}</span>{" "}
                  <code>
                    {relation.from} → {relation.to ?? "?"}
                  </code>
                </p>
              )}
            </For>
          </>
        )}
      </Match>
      <Match when={props.witness.kind === "fact" && props.witness}>
        {(witness) => (
          <>
            <p>
              {
                props.report.facts.find(
                  (fact) =>
                    fact.id === witness().factId &&
                    fact.version === witness().version &&
                    fact.revisionSide === props.revisionSide,
                )?.claim
              }
            </p>
            <code>{witness().anchor}</code>
            <dl>
              <dt>{language.t("orchestra.atlas.narrative.version")}</dt>
              <dd>
                <code>{witness().version}</code>
              </dd>
            </dl>
            <p>
              {language.t(
                witness().change === "anchor-change"
                  ? "orchestra.atlas.impact.anchorInspection"
                  : `orchestra.atlas.impact.change.${witness().change}`,
              )}
            </p>
          </>
        )}
      </Match>
      <Match when={props.witness.kind === "composition" && props.witness}>
        {(witness) => (
          <>
            <p>{language.t("orchestra.atlas.impact.compositionNote")}</p>
            <ol class="ati-path">
              <li>
                <code>{witness().child}</code>
              </li>
              <For each={witness().ancestors}>
                {(id) => (
                  <li>
                    <code>{id}</code>
                  </li>
                )}
              </For>
            </ol>
          </>
        )}
      </Match>
    </Switch>
  )
}
