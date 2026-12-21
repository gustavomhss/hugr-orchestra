import { For, Show } from "solid-js"
import type { AtlasQueryPlanResult } from "@orchestra/schema/atlas-query"
import { useLanguage } from "@/context/language"
import { Btn } from "../kit/controls"

export function AtlasQueryPlanPreview(props: {
  plan: Extract<AtlasQueryPlanResult, { state: "planned" }>
  currentManifestId: string
  disabled?: boolean
  onAccept: () => void
}) {
  const language = useLanguage()
  return (
    <div class="atq-plan">
      <span class="atw-eyebrow">{language.t("orchestra.atlas.query.proposedPlan")}</span>
      <p>{props.plan.interpretation}</p>
      <dl>
        <dt>{language.t("orchestra.atlas.v2.scope")}</dt>
        <dd>
          <code>{props.plan.operation.scope}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.v2.queries.mode")}</dt>
        <dd>{language.t(`orchestra.atlas.v2.queries.${props.plan.operation.mode}`)}</dd>
        <Show when={props.plan.operation.mode === "facts"}>
          <dt>{language.t("orchestra.atlas.v2.queries.filterText")}</dt>
          <dd>{props.plan.operation.text || "—"}</dd>
        </Show>
        <Show when={props.plan.operation.mode === "dependents"}>
          <dt>{language.t("orchestra.atlas.query.depth")}</dt>
          <dd>
            {props.plan.operation.maxDepth === null
              ? language.t("orchestra.atlas.query.depthAll")
              : language.t("orchestra.atlas.query.depthValue", { depth: props.plan.operation.maxDepth })}
          </dd>
        </Show>
        <Show when={props.plan.operation.verification}>
          {(verification) => (
            <>
              <dt>{language.t("orchestra.atlas.query.verificationKind")}</dt>
              <dd>{language.t(`orchestra.atlas.query.kind.${verification().kind}`)}</dd>
              <dt>{language.t("orchestra.atlas.query.target")}</dt>
              <dd>
                <code>{verification().target}</code>
              </dd>
              <Show when={verification().kind === "count"}>
                <dt>
                  {language.t(verification().exact ? "orchestra.atlas.query.exact" : "orchestra.atlas.query.minimum")}
                </dt>
                <dd>{verification().min ?? language.t("orchestra.atlas.workspace.unknown")}</dd>
              </Show>
              <Show when={verification().kind === "count" || verification().kind === "negation"}>
                <dt>{language.t("orchestra.atlas.query.world")}</dt>
                <dd>
                  <code>{verification().world || language.t("orchestra.atlas.workspace.unknown")}</code>
                </dd>
              </Show>
            </>
          )}
        </Show>
      </dl>
      <details>
        <summary>{language.t("orchestra.atlas.workspace.factEvidence")}</summary>
        <dl>
          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
          <dd>
            <code>{props.plan.manifestId}</code>
          </dd>
        </dl>
        <For each={props.plan.sourceRefs}>
          {(ref) => (
            <p>
              <code>{ref}</code>
            </p>
          )}
        </For>
      </details>
      <p class="atw-note">
        {language.t(
          props.plan.manifestId !== props.currentManifestId
            ? "orchestra.atlas.query.changed"
            : "orchestra.atlas.query.planNote",
        )}
      </p>
      <Btn
        primary
        label={language.t("orchestra.atlas.query.usePlan")}
        disabled={props.plan.manifestId !== props.currentManifestId || props.disabled}
        onClick={props.onAccept}
      />
    </div>
  )
}
