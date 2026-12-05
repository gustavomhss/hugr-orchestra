import { For, Show, Switch, Match } from "solid-js"
import type { AtlasImpactInclusion, AtlasImpactReport, AtlasImpactWitness } from "@orchestra/schema/atlas-impact"
import { useLanguage } from "../../../../context/language"
import { AtlasIdentityValue, AtlasPathSummary } from "./exploration-identity"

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
                    <AtlasPathSummary value={id} />
                    <details class="ati-record-identities">
                      <summary>{language.t("orchestra.atlas.v2.identity.reference")}</summary>
                      <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={id} sourcePath />
                    </details>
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
            <details class="ati-record-identities">
              <summary>{language.t("orchestra.atlas.impact.recordIdentityDetails")}</summary>
              <dl>
                <dt>{language.t("orchestra.atlas.impact.base")}</dt>
                <dd>
                  <Show when={witness().before} fallback="∅">
                    {(value) => <AtlasIdentityValue label={language.t("orchestra.atlas.impact.base")} value={value()} />}
                  </Show>
                </dd>
                <dt>{language.t("orchestra.atlas.impact.head")}</dt>
                <dd>
                  <Show when={witness().after} fallback="∅">
                    {(value) => <AtlasIdentityValue label={language.t("orchestra.atlas.impact.head")} value={value()} />}
                  </Show>
                </dd>
              </dl>
            </details>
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
            <AtlasPathSummary value={witness().anchor} />
            <details class="ati-record-identities">
              <summary>{language.t("orchestra.atlas.impact.sourceFullReference")}</summary>
              <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={witness().anchor} sourcePath />
              <dl>
                <dt>{language.t("orchestra.atlas.narrative.version")}</dt>
                <dd>
                  <AtlasIdentityValue label={language.t("orchestra.atlas.narrative.version")} value={witness().version} />
                </dd>
              </dl>
            </details>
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
                <AtlasPathSummary value={witness().child} />
                <details class="ati-record-identities">
                  <summary>{language.t("orchestra.atlas.v2.identity.reference")}</summary>
                  <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={witness().child} sourcePath />
                </details>
              </li>
              <For each={witness().ancestors}>
                {(id) => (
                  <li>
                    <AtlasPathSummary value={id} />
                    <details class="ati-record-identities">
                      <summary>{language.t("orchestra.atlas.v2.identity.reference")}</summary>
                      <AtlasIdentityValue label={language.t("orchestra.atlas.impact.sourceReference")} value={id} sourcePath />
                    </details>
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
