import { For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"
import { Btn } from "../kit/controls"
import { SourceLink } from "./read-context"
import type { AtlasSourceReference } from "./types"
import { AtlasFactActions } from "./knowledge-actions"
import { AtlasFactReasoning } from "./fact-reasoning"
import { FactConfidence } from "./fact-confidence"
import { AtlasIdentityValue } from "./exploration-identity"
import { RecordedContentNote } from "./knowledge-primitives"
import type { AtlasObjectLocation } from "./reading-location"
import "./knowledge.css"

export function AtlasFactDetail(props: {
  fact: AtlasFact
  manifestId?: string
  objectLocation?: AtlasObjectLocation
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenObject: (id: string) => void
  onOpenFact?: (key: string) => void
}) {
  const language = useLanguage()
  const anchor = () => props.fact.anchor?.qualifiedPath ?? props.fact.file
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
      <span class="atw-eyebrow">{language.t(
        props.fact.kind === "candidate" ? "orchestra.atlas.v2.fact.candidate" : "orchestra.atlas.workspace.factContext",
      )}</span>
      <h2 dir="auto">{props.fact.claim}</h2>
      <RecordedContentNote content={{ text: props.fact.claim, origin: reference() }} />
      <section>
        <h3>{language.t("orchestra.atlas.workspace.factEvidence")}</h3>
        <SourceLink source={reference()} onOpen={props.onOpenSource} />
      </section>
      <FactConfidence fact={props.fact} />
      <p class="atv-fact-confidence-note">{language.t("orchestra.atlas.workspace.factConfidenceNote")}</p>
      <details class="atk-fact-help">
        <summary>{language.t("orchestra.atlas.v2.fact.statesHelp")}</summary>
        <p>{language.t("orchestra.atlas.v2.fact.authorityHelp")}</p>
        <p>{language.t("orchestra.atlas.v2.fact.proofHelp")}</p>
      </details>
      <Show when={props.fact.retired || props.fact.drift}>
        <p class="atk-notice">
          <span>
            {language.t(
              props.fact.retired ? "orchestra.atlas.knowledge.retiredNote" : "orchestra.atlas.knowledge.driftNote",
            )}
          </span>
        </p>
      </Show>
      <section>
        <h3>{language.t("orchestra.atlas.workspace.factAnchor")}</h3>
        <p class="atv-note">{language.t("orchestra.atlas.v2.fact.anchorHelp")}</p>
        <strong class="atk-anchor-name" dir="ltr" title={props.fact.file || anchor()}>{props.fact.file.split("/").at(-1) || anchor()}</strong>
        <details class="atv-identity" data-fact-anchor>
          <summary>{language.t("orchestra.atlas.v2.identity.path")}</summary>
          <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={anchor()} />
        </details>
        <Btn
          label={language.t("orchestra.atlas.workspace.factLocate")}
          icon="atlas"
          disabled={props.objectLocation !== "available"}
          onClick={() => { if (props.objectLocation === "available") props.onOpenObject(props.fact.file) }}
        />
        <Show when={props.objectLocation !== "available"}>
          <p class="atv-note" data-atlas-location-unavailable={props.objectLocation ?? "incompatible-reading"}>
            {language.t(props.objectLocation === "missing-object"
              ? "orchestra.atlas.workspace.mapObjectMissing" : "orchestra.atlas.workspace.mapReadingMismatch")}
          </p>
        </Show>
      </section>
      <Show when={props.fact.provenance && Object.keys(props.fact.provenance).length}>
        <section>
          <h3>{language.t("orchestra.atlas.knowledge.provenance")}</h3>
          <div class="atk-provenance-list">
            <For each={Object.entries(props.fact.provenance ?? {})}>
              {([claim, source]) => (
                <div>
                  <p dir="auto">{claim}</p>
                  <code dir="ltr">{source.source}</code>
                  <span class="atk-state">
                    {language.t(
                      source.trusted
                        ? "orchestra.atlas.knowledge.sourceTrusted"
                        : "orchestra.atlas.knowledge.sourceUnverified",
                    )}
                  </span>
                  <Show when={source.sha}>
                    <code dir="ltr">{source.sha}</code>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>
      <Show when={props.fact.drift}>
        {(drift) => (
          <section>
            <h3>{language.t("orchestra.atlas.fact.changed")}</h3>
            <p class="atv-note" dir="auto">{drift().stat}</p>
            <div class="atk-change-refs">
              <For each={drift().commits}>
                {([sha, subject]) => (
                  <div>
                    <code dir="ltr" title={sha}>{sha}</code>
                    <span dir="auto">{subject}</span>
                  </div>
                )}
              </For>
            </div>
            <For each={drift().hunks}>
              {(hunk) => (
                <details class="atk-diff">
                  <summary>
                    <code dir="ltr">{hunk.at}</code>
                  </summary>
                  <pre dir="ltr" tabindex="0" role="region" aria-label={hunk.at}>{hunk.lines.join("\n")}</pre>
                </details>
              )}
            </For>
          </section>
        )}
      </Show>
      <Show when={props.fact.supersededBy || props.fact.sameAs?.length}>
        <section>
          <h3>{language.t("orchestra.atlas.fact.related")}</h3>
          <div class="atk-related-facts">
            <Show when={props.fact.supersededBy}>
              {(key) => (
                <div>
                  <span>{language.t("orchestra.atlas.knowledge.replacedBy")}</span>
                  <Btn label={key()} disabled={!props.onOpenFact} onClick={() => props.onOpenFact?.(key())} />
                </div>
              )}
            </Show>
            <For each={props.fact.sameAs}>
              {(key) => (
                <div>
                  <span>{language.t("orchestra.atlas.fact.related.sameAs")}</span>
                  <Btn label={key} disabled={!props.onOpenFact} onClick={() => props.onOpenFact?.(key)} />
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>
      <Show when={props.fact.why}>{(id) => <AtlasFactReasoning id={id()} />}</Show>
      <details class="atw-raw atv-identity" data-fact-identity>
        <summary>{language.t("orchestra.atlas.workspace.factIdentity")}</summary>
        <dl class="atw-source-data">
          <dt>{language.t("orchestra.atlas.fact.tech.nodeKey")}</dt>
          <dd>
            <AtlasIdentityValue label={language.t("orchestra.atlas.fact.tech.nodeKey")} value={props.fact.key} />
          </dd>
          <dt>{language.t("orchestra.atlas.fact.tech.contentHash")}</dt>
          <dd>
            <AtlasIdentityValue label={language.t("orchestra.atlas.fact.tech.contentHash")} value={props.fact.hash} />
          </dd>
          <dt>{language.t("orchestra.atlas.fact.tech.scope")}</dt>
          <dd>
            <AtlasIdentityValue label={language.t("orchestra.atlas.fact.tech.scope")} value={props.fact.scope} />
          </dd>
          <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.read.revision")} value={props.fact.derivedAt} /></dd>
          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.read.manifest")} value={props.manifestId ?? language.t("orchestra.atlas.workspace.unknown")} /></dd>
          <dt>{language.t("orchestra.atlas.knowledge.authority")}</dt>
          <dd><code>{props.fact.tier || language.t("orchestra.atlas.workspace.unknown")}</code></dd>
          <dt>{language.t("orchestra.atlas.knowledge.authoring")}</dt>
          <dd><code>{props.fact.authoring || language.t("orchestra.atlas.workspace.unknown")}</code></dd>
          <dt>{language.t("orchestra.atlas.workspace.factStatus")}</dt>
          <dd><code>{props.fact.storedFreshness ?? language.t("orchestra.atlas.workspace.unknown")}</code></dd>
          <Show when={props.fact.why}>
            <dt>{language.t("orchestra.atlas.fact.tech.answerRef")}</dt>
            <dd>
              <code>{props.fact.why}</code>
            </dd>
          </Show>
        </dl>
      </details>
      <AtlasFactActions fact={props.fact} manifestId={props.manifestId} />
    </article>
  )
}
