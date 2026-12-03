import { For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { FactList, NodeKind, ReadContext, SourceLink } from "./read-context"
import type { AtlasExplorerNode, AtlasOwnershipDocumentProps, AtlasSourceReference } from "./types"
import "./atlas-v2.css"
import "./knowledge.css"

export type AtlasOwnershipTerritory = {
  name: string
  owner: string
  tier: string
  globs: readonly string[]
  source?: AtlasSourceReference
}

export function AtlasOwnershipDocument(
  props: AtlasOwnershipDocumentProps & {
    territory?: AtlasOwnershipTerritory
    onPublish?: () => void
    onManage?: () => void
  },
) {
  const language = useLanguage()
  const target = () => props.preparationTarget ?? props.scope
  const evidenceLabel = (state: "verified" | "unknown" | "unavailable") =>
    language.t(
      state === "verified"
        ? "orchestra.atlas.v2.document.verified"
        : state === "unknown"
          ? "orchestra.atlas.v2.document.unknown"
          : "orchestra.atlas.v2.document.unavailableEvidence",
    )

  function evidenceRow(
    label: string,
    evidence: { state: "verified" | "unknown" | "unavailable"; source?: AtlasSourceReference },
  ) {
    return (
      <div class="atv-evidence-row" data-state={evidence.state}>
        <dt>{label}</dt>
        <dd>
          <span>
            <Icon name={evidence.state === "verified" ? "checkc" : "minusc"} />
            {evidenceLabel(evidence.state)}
          </span>
          <Show when={evidence.source}>{(source) => <SourceLink source={source()} onOpen={props.onOpenSource} />}</Show>
        </dd>
      </div>
    )
  }

  function relations(label: string, nodes: readonly AtlasExplorerNode[], empty: string) {
    return (
      <section class="atv-related-section">
        <h3>
          {label}
          <span>{nodes.length}</span>
        </h3>
        <For each={nodes} fallback={<p class="atv-muted">{empty}</p>}>
          {(node) => (
            <button type="button" class="atv-related-object" onClick={() => props.onSelect(node.id)}>
              <span>
                <NodeKind node={node} />
                <strong>{node.title}</strong>
                <code>{node.path}</code>
              </span>
              <Icon name="arrow" />
            </button>
          )}
        </For>
      </section>
    )
  }

  return (
    <div class="atlas-v2 atv-ownership-page" data-atlas-v2="ownership-document" data-scope-id={props.scope.id}>
      <header class="atv-page-head">
        <div class="atv-page-heading">
          <button type="button" class="atv-back-link" onClick={props.onBack}>
            <Icon name="back" />
            {language.t("orchestra.atlas.v2.back")}
          </button>
          <div class="atv-title-line">
            <span class="atv-page-icon">
              <Icon name="fact" />
            </span>
            <div>
              <span class="atv-eyebrow">{language.t("orchestra.atlas.v2.ownership")}</span>
              <h1>{props.scope.title}</h1>
            </div>
          </div>
          <p class="atv-page-description">{language.t("orchestra.atlas.v2.document.description")}</p>
        </div>
        <div class="atv-preparation" data-preparation-target={target().id}>
          <span>
            {language.t("orchestra.atlas.v2.prepare.target")}
            <strong>{target().title}</strong>
          </span>
          <Btn
            label={language.t("orchestra.atlas.v2.prepare")}
            icon="stack"
            disabled={!props.onPrepare}
            tip={!props.onPrepare ? language.t("orchestra.atlas.v2.prepare.unavailable") : undefined}
            onClick={() => props.onPrepare?.(target().id)}
          />
          <Show when={props.onPublish}>
            <Btn
              label={language.t("orchestra.atlas.knowledge.preparePublication")}
              icon="fact"
              onClick={() => props.onPublish?.()}
            />
          </Show>
          <Show when={props.onManage}>
            <Btn
              label={language.t("orchestra.atlas.sheets.territory.title")}
              icon="territory"
              onClick={() => props.onManage?.()}
            />
          </Show>
        </div>
      </header>

      <ReadContext read={props.read} onOpenSource={props.onOpenSource} />

      <div class="atv-document-layout">
        <article class="atv-document" aria-label={language.t("orchestra.atlas.v2.document.title")}>
          <header class="atv-document-masthead">
            <NodeKind node={props.scope} />
            <span>
              {language.t(
                props.document?.mode === "snapshot"
                  ? "orchestra.atlas.v2.document.snapshot"
                  : props.document
                    ? "orchestra.atlas.v2.document.current"
                    : "orchestra.atlas.v2.document.unavailable",
              )}
            </span>
          </header>
          <div class="atv-document-body">
            <div class="atv-document-title">
              <span class="atv-eyebrow">{language.t("orchestra.atlas.v2.document.title")}</span>
              <h2>{props.scope.title}</h2>
              <code>{props.scope.path || props.scope.id}</code>
            </div>
            <Show
              when={props.document}
              fallback={
                <div class="atv-document-unavailable">
                  <Icon name="fact" />
                  <p>{language.t("orchestra.atlas.v2.ownership.unavailable")}</p>
                </div>
              }
            >
              {(document) => (
                <>
                  <p class="atv-document-lead" classList={{ "atv-muted": !document().summary }}>
                    {document().summary ?? language.t("orchestra.atlas.v2.document.noSummary")}
                  </p>
                  <Show when={document().source}>
                    {(source) => (
                      <div class="atv-document-source">
                        <SourceLink source={source()} onOpen={props.onOpenSource} />
                      </div>
                    )}
                  </Show>

                  <section class="atv-document-section">
                    <div class="atv-section-title">
                      <h3>{language.t("orchestra.atlas.v2.document.rules")}</h3>
                      <span>{document().rules.length}</span>
                    </div>
                    <ol class="atv-document-rules">
                      <For
                        each={document().rules}
                        fallback={
                          <li class="atv-document-empty">{language.t("orchestra.atlas.v2.document.noRules")}</li>
                        }
                      >
                        {(rule) => (
                          <li>
                            <span class="atv-rule-tier">{rule.tier}</span>
                            <div>
                              <Show when={rule.factKey} fallback={<p>{rule.claim}</p>}>
                                {(key) => (
                                  <button type="button" class="atv-rule-link" onClick={() => props.onOpenFact(key())}>
                                    <span>{rule.claim}</span>
                                    <Icon name="arrow" />
                                  </button>
                                )}
                              </Show>
                              <Show when={rule.source}>
                                {(source) => <SourceLink source={source()} onOpen={props.onOpenSource} />}
                              </Show>
                            </div>
                          </li>
                        )}
                      </For>
                    </ol>
                  </section>

                  <section class="atv-document-section">
                    <div class="atv-section-title">
                      <h3>{language.t("orchestra.atlas.v2.document.advisory")}</h3>
                      <span>{document().advisory.length + (document().unlinkedAdvisory?.length ?? 0)}</span>
                    </div>
                    <Show
                      when={document().advisory.length || document().unlinkedAdvisory?.length}
                      fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.document.noAdvisory")}</p>}
                    >
                      <Show when={document().advisory.length}>
                        <FactList facts={document().advisory} onOpen={props.onOpenFact} />
                      </Show>
                      <For each={document().unlinkedAdvisory}>
                        {(rule) => (
                          <div class="atw-unlinked-advisory">
                            <p>{rule.claim}</p>
                            <p class="atv-note">{language.t("orchestra.atlas.workspace.unlinkedAdvisory")}</p>
                            <code>{rule.id}</code>
                          </div>
                        )}
                      </For>
                    </Show>
                  </section>
                </>
              )}
            </Show>
          </div>
        </article>

        <aside class="atv-document-margin">
          <section class="atv-margin-section atk-ownership-responsibility">
            <h2>
              <Icon name="agents" />
              {language.t("orchestra.atlas.knowledge.responsibility")}
            </h2>
            <p class="atv-note">{language.t("orchestra.atlas.knowledge.responsibilityNote")}</p>
            <For
              each={props.owners}
              fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.owner.missing")}</p>}
            >
              {(owner) => (
                <div class="atk-owner-declaration">
                  <strong>{owner.name}</strong>
                  <Show when={owner.source}>
                    {(source) => <SourceLink source={source()} onOpen={props.onOpenSource} />}
                  </Show>
                </div>
              )}
            </For>
            <Show when={props.territory}>
              {(territory) => (
                <details class="atk-territory-coverage">
                  <summary>
                    {language.t("orchestra.atlas.knowledge.declaredCoverage")}
                    <Icon name="chev" />
                  </summary>
                  <dl>
                    <dt>{language.t("orchestra.atlas.knowledge.territory")}</dt>
                    <dd>{territory().name}</dd>
                    <dt>{language.t("orchestra.atlas.knowledge.authority")}</dt>
                    <dd>{territory().tier}</dd>
                  </dl>
                  <For each={territory().globs}>{(glob) => <code>{glob}</code>}</For>
                </details>
              )}
            </Show>
          </section>
          <section class="atv-margin-section atk-ownership-policy">
            <h2>
              <Icon name="lock" />
              {language.t("orchestra.atlas.knowledge.policyAccess")}
            </h2>
            <p class="atv-note">{language.t("orchestra.atlas.knowledge.policyAccessNote")}</p>
            <Show
              when={props.policy}
              fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.policy.missing")}</p>}
            >
              {(policy) => (
                <div class="atk-owner-declaration">
                  <strong>{policy().label}</strong>
                  <Show when={policy().source}>
                    {(source) => <SourceLink source={source()} onOpen={props.onOpenSource} />}
                  </Show>
                </div>
              )}
            </Show>
          </section>
          <section class="atv-margin-section">
            <h2>{language.t("orchestra.atlas.v2.document.evidence")}</h2>
            <dl class="atv-evidence-status">
              <div class="atv-evidence-row">
                <dt>{language.t("orchestra.atlas.v2.document.readable")}</dt>
                <dd>
                  <span>
                    <Icon name={props.document ? "eye" : "minusc"} />
                    {language.t(
                      props.document
                        ? "orchestra.atlas.v2.document.available"
                        : "orchestra.atlas.v2.document.unavailable",
                    )}
                  </span>
                </dd>
              </div>
              {evidenceRow(language.t("orchestra.atlas.v2.document.publication"), props.publication)}
              {evidenceRow(language.t("orchestra.atlas.v2.document.delivery"), props.delivery)}
            </dl>
            <p class="atv-note">{language.t("orchestra.atlas.v2.document.evidenceNote")}</p>
          </section>
          <section class="atv-margin-section">
            <h2>{language.t("orchestra.atlas.v2.document.relations")}</h2>
            {relations(
              language.t("orchestra.atlas.v2.consumers"),
              props.consumers,
              language.t("orchestra.atlas.v2.noConsumers"),
            )}
            {relations(
              language.t("orchestra.atlas.v2.dependencies"),
              props.dependencies,
              language.t("orchestra.atlas.v2.noDependencies"),
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
