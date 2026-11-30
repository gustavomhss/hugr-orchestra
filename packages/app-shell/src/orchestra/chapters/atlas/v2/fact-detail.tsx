import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"
import { Btn } from "../kit/controls"
import { SourceLink } from "./read-context"
import type { AtlasSourceReference } from "./types"

export function AtlasFactDetail(props: {
  fact: AtlasFact
  manifestId?: string
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenObject: (id: string) => void
}) {
  const language = useLanguage()
  const reference = (): AtlasSourceReference => ({
    id: props.fact.key,
    label: props.fact.file,
    path: props.fact.file,
    revision: props.fact.derivedAt,
    manifestId: props.manifestId,
    kind: "knowledge",
  })
  return (
    <article class="atlas-v2 atw-fact-detail" data-fact-detail={props.fact.key}>
      <span class="atw-eyebrow">{language.t("orchestra.atlas.workspace.factContext")}</span>
      <h2>{props.fact.claim}</h2>
      <div class="atv-fact-heading">
        <span class="atv-fact-authority">{props.fact.tier}</span>
        <span>
          {language.t(
            props.fact.kind === "candidate"
              ? "orchestra.atlas.v2.fact.candidate"
              : props.fact.tier === "T2"
                ? "orchestra.atlas.v2.fact.advisory"
                : "orchestra.atlas.v2.fact.governing",
          )}
        </span>
      </div>
      <section>
        <h3>{language.t("orchestra.atlas.workspace.factAnchor")}</h3>
        <code>{props.fact.anchor?.qualifiedPath ?? props.fact.file}</code>
        <Btn
          label={language.t("orchestra.atlas.workspace.factOpenCode")}
          icon="atlas"
          onClick={() => props.onOpenObject(props.fact.file)}
        />
      </section>
      <section>
        <h3>{language.t("orchestra.atlas.workspace.factEvidence")}</h3>
        <SourceLink source={reference()} onOpen={props.onOpenSource} />
        <dl class="atw-source-data">
          <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
          <dd>
            <code>{props.fact.derivedAt}</code>
          </dd>
          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
          <dd>
            <code>{props.manifestId ?? language.t("orchestra.atlas.workspace.unknown")}</code>
          </dd>
          <dt>{language.t("orchestra.atlas.workspace.factStatus")}</dt>
          <dd>{props.fact.storedFreshness ?? language.t("orchestra.atlas.workspace.unknown")}</dd>
        </dl>
      </section>
      <details class="atw-raw">
        <summary>{language.t("orchestra.atlas.workspace.factIdentity")}</summary>
        <dl class="atw-source-data">
          <dt>{language.t("orchestra.atlas.fact.tech.nodeKey")}</dt>
          <dd>
            <code>{props.fact.key}</code>
          </dd>
          <dt>{language.t("orchestra.atlas.fact.tech.contentHash")}</dt>
          <dd>
            <code>{props.fact.hash}</code>
          </dd>
          <dt>{language.t("orchestra.atlas.fact.tech.scope")}</dt>
          <dd>
            <code>{props.fact.scope}</code>
          </dd>
          <Show when={props.fact.why}>
            <dt>{language.t("orchestra.atlas.fact.tech.answerRef")}</dt>
            <dd>
              <code>{props.fact.why}</code>
            </dd>
          </Show>
        </dl>
      </details>
    </article>
  )
}
