import { For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"
import { Btn } from "../kit/controls"
import { SourceLink } from "./read-context"
import type { AtlasSourceReference } from "./types"
import { AtlasFactActions } from "./knowledge-actions"
import { AtlasFactReasoning } from "./fact-reasoning"
import { knowledgeState } from "./knowledge-data"
import "./knowledge.css"

export function AtlasFactDetail(props: {
  fact: AtlasFact
  manifestId?: string
  onOpenSource: (source: AtlasSourceReference) => void
  onOpenObject: (id: string) => void
  onOpenFact?: (key: string) => void
}) {
  const language = useLanguage()
  const authorityLabel = () => {
    if (props.fact.retired) return "orchestra.atlas.v2.fact.retiredStatus"
    if (props.fact.kind === "candidate") return "orchestra.atlas.v2.fact.candidate"
    if (knowledgeState(props.fact) === "drifted") return "orchestra.atlas.knowledge.state.drifted"
    if (props.fact.tier === "T2") return "orchestra.atlas.v2.fact.advisory"
    if (props.fact.tier === "T0" || props.fact.tier === "T1") return "orchestra.atlas.v2.fact.governing"
    return "orchestra.atlas.v2.fact.authorityUnknown"
  }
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
        <Show when={props.fact.tier}>
          <span class="atv-fact-authority">{props.fact.tier}</span>
        </Show>
        <span>{language.t(authorityLabel())}</span>
      </div>
      <div class="atk-fact-state-grid">
        <div>
          <span>{language.t("orchestra.atlas.knowledge.authoring")}</span>
          <strong>{props.fact.authoring || language.t("orchestra.atlas.workspace.unknown")}</strong>
        </div>
        <div>
          <span>{language.t("orchestra.atlas.knowledge.proof")}</span>
          <strong>
            {language.t(
              props.fact.seal === "proven"
                ? "orchestra.atlas.knowledge.proofRecorded"
                : "orchestra.atlas.knowledge.noProof",
            )}
          </strong>
        </div>
      </div>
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
        <code>{props.fact.anchor?.qualifiedPath ?? props.fact.file}</code>
        <Btn
          label={language.t("orchestra.atlas.workspace.factLocate")}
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
      <Show when={props.fact.provenance && Object.keys(props.fact.provenance).length}>
        <section>
          <h3>{language.t("orchestra.atlas.knowledge.provenance")}</h3>
          <div class="atk-provenance-list">
            <For each={Object.entries(props.fact.provenance ?? {})}>
              {([claim, source]) => (
                <div>
                  <p>{claim}</p>
                  <code>{source.source}</code>
                  <span class="atk-state">
                    {language.t(
                      source.trusted
                        ? "orchestra.atlas.knowledge.sourceTrusted"
                        : "orchestra.atlas.knowledge.sourceUnverified",
                    )}
                  </span>
                  <Show when={source.sha}>
                    <code>{source.sha}</code>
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
            <p class="atv-note">{drift().stat}</p>
            <div class="atk-change-refs">
              <For each={drift().commits}>
                {([sha, subject]) => (
                  <div>
                    <code>{sha}</code>
                    <span>{subject}</span>
                  </div>
                )}
              </For>
            </div>
            <For each={drift().hunks}>
              {(hunk) => (
                <details class="atk-diff">
                  <summary>
                    <code>{hunk.at}</code>
                  </summary>
                  <pre>{hunk.lines.join("\n")}</pre>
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
      <AtlasFactActions fact={props.fact} manifestId={props.manifestId} />
    </article>
  )
}
