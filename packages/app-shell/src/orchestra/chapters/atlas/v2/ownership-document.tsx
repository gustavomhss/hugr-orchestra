import { For, Show, type JSX } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { FactList, NodeKind, ReadContext, SourceLink } from "./read-context"
import type { AtlasDocumentRule, AtlasExplorerNode, AtlasOwnershipDocumentProps, AtlasSourceReference } from "./types"
import "./atlas-v2.css"
import "./knowledge.css"
import "./ownership.css"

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
    loading?: boolean
    preparationOpen?: boolean
    scopeControl?: JSX.Element
    onPublish?: () => void
    onManage?: () => void
    onInspectImplementation?: () => void
    contextTarget?: { id: string; title: string }
    onUseContextTarget?: () => void
  },
) {
  const language = useLanguage()
  let scopeHeading: HTMLHeadingElement | undefined
  const summaryIsScope = (summary: string | undefined) =>
    !!summary && (summary === props.scope.id || summary === props.scope.path)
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
                <strong dir="auto" title={node.title}>{node.title}</strong>
                <code dir="ltr" title={node.path}>{node.path}</code>
              </span>
              <Icon name="arrow" />
            </button>
          )}
        </For>
      </section>
    )
  }

  function statements(rules: readonly AtlasDocumentRule[], title: string, empty: string) {
    return (
      <section class="atv-document-section">
        <div class="atv-section-title">
          <h3>{title}</h3>
          <span>{rules.length}</span>
        </div>
        <ol class="atv-document-rules">
          <For each={rules} fallback={<li class="atv-document-empty">{empty}</li>}>
            {(rule) => (
              <li data-document-rule={rule.id}>
                <span class="atv-rule-tier">{rule.tier}</span>
                <div>
                  <Show when={rule.factKey} fallback={<p class="atv-rule-claim" dir="auto">{rule.claim}</p>}>
                    {(key) => (
                      <button type="button" class="atv-rule-link" onClick={() => props.onOpenFact(key())}>
                        <span class="atv-rule-claim" dir="auto">{rule.claim}</span>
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
        <Show when={rules.some((rule) => ["T0", "T1", "T2"].includes(rule.tier))}>
          <p class="atv-note atv-rule-explanation">{language.t("orchestra.atlas.ownership.document.tiersNote")}</p>
        </Show>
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
          <h1>{language.t("orchestra.atlas.v2.ownership")}</h1>
          <div class="atv-ownership-scope" data-ownership-target={props.scope.id}>
            <div class="atv-ownership-identity">
              <div class="atv-ownership-target">
                <NodeKind node={props.scope} />
                <h2 ref={scopeHeading} tabIndex={-1}><bdi>{props.scope.title}</bdi></h2>
              </div>
              <Show when={props.contextTarget}>
                {(target) => <p class="atv-ownership-reading-target" data-ownership-context-target={target().id}>
                  {language.t("orchestra.atlas.ownership.document.readingTargets", {
                    object: props.scope.title, target: target().title,
                  })}
                </p>}
              </Show>
              <details class="atv-ownership-scope-details">
                <summary>{language.t("orchestra.atlas.ownership.document.scopeDetails")}</summary>
                <code class="atv-ownership-path" dir="ltr" title={props.scope.path}>{props.scope.path}</code>
                <Show when={props.contextTarget}>
                  {(target) => <div class="atv-ownership-context-detail">
                    <span>{language.t("orchestra.atlas.v2.prepare.target")}</span>
                    <code dir="ltr">{target().id}</code>
                    <Show when={props.onUseContextTarget && target().id !== props.scope.id}>
                      <Btn icon="pin" label={language.t("orchestra.atlas.v2.prepare.use")} onClick={() => {
                        props.onUseContextTarget?.()
                        queueMicrotask(() => scopeHeading?.focus({ preventScroll: true }))
                      }} />
                    </Show>
                  </div>}
                </Show>
                <Show when={props.onManage}>
                  <Btn
                    label={language.t("orchestra.atlas.sheets.territory.title")}
                    icon="territory"
                    onClick={() => props.onManage?.()}
                  />
                </Show>
              </details>
            </div>
            <Show when={props.scopeControl}>
              <label class="atv-ownership-picker">
                <span>{language.t("orchestra.atlas.v2.scope")}</span>
                {props.scopeControl}
              </label>
            </Show>
          </div>
        </div>
        <Show when={props.onPublish || props.onInspectImplementation}>
          <div class="atv-ownership-actions">
            <Show when={props.onPublish}>
              <Btn
                primary={!props.preparationOpen}
                label={language.t("orchestra.atlas.knowledge.prepareOwnershipFiles")}
                icon="fact"
                onClick={() => props.onPublish?.()}
              />
            </Show>
            <Show when={props.onInspectImplementation}>
              <Btn
                label={language.t("orchestra.atlas.v2.reader.atlasViewCode")}
                icon="code"
                onClick={() => props.onInspectImplementation?.()}
              />
            </Show>
            <details class="atv-ownership-action-details">
              <summary>{language.t("orchestra.atlas.ownership.document.filesNote")}</summary>
              <p class="atv-ownership-intro">{language.t(props.onPublish
                ? "orchestra.atlas.host.ownershipPurpose"
                : "orchestra.atlas.v2.document.description")}</p>
            </details>
          </div>
        </Show>
      </header>

      <div class="atv-document-layout">
        <article class="atv-document" aria-label={language.t("orchestra.atlas.v2.document.title")}>
          <div class="atv-document-body">
            <div class="atv-document-title">
              <h2>{language.t("orchestra.atlas.v2.document.title")}</h2>
              <Show when={props.document}>
                {(document) => (
                  <span class="atv-note">
                    {language.t(
                      document().mode === "snapshot"
                        ? "orchestra.atlas.v2.document.snapshot"
                        : "orchestra.atlas.v2.document.current",
                    )}
                  </span>
                )}
              </Show>
            </div>
            <Show
              when={props.document}
              fallback={
                <p class="atv-ownership-status atv-muted" role="status">
                  {language.t(
                    props.loading ? "orchestra.atlas.v2.read.loading" : "orchestra.atlas.v2.ownership.unavailable",
                  )}
                </p>
              }
            >
              {(document) => (
                <>
                  <Show when={document().summary && !summaryIsScope(document().summary)}>
                    <p class="atv-document-lead" dir="auto">{document().summary}</p>
                  </Show>
                  <Show when={document().summary && !summaryIsScope(document().summary) ? document().source : undefined}>
                    {(source) => <div class="atv-document-source">
                      <SourceLink source={source()} onOpen={props.onOpenSource} />
                    </div>}
                  </Show>
                  <Show when={summaryIsScope(document().summary) || !document().summary}>
                    <details class="atv-document-origin">
                      <summary>{language.t("orchestra.atlas.ownership.document.origin")}</summary>
                      <Show when={summaryIsScope(document().summary)}>
                        <code class="atv-document-unit" data-document-unit dir="ltr">{document().summary}</code>
                      </Show>
                      <Show when={!document().summary}>
                        <p class="atv-muted">{language.t("orchestra.atlas.v2.document.noSummary")}</p>
                      </Show>
                      <Show when={document().source}>
                        {(source) => <div class="atv-document-source">
                          <SourceLink source={source()} onOpen={props.onOpenSource} />
                        </div>}
                      </Show>
                    </details>
                  </Show>

                  {statements(
                    document().rules,
                    language.t("orchestra.atlas.v2.document.invariants"),
                    language.t("orchestra.atlas.v2.document.noInvariants"),
                  )}
                  <Show when={document().gotchas}>
                    {(gotchas) =>
                      statements(
                        gotchas(),
                        language.t("orchestra.atlas.v2.document.gotchas"),
                        language.t("orchestra.atlas.v2.document.noGotchas"),
                      )
                    }
                  </Show>

                  <section class="atv-document-section">
                    <div class="atv-section-title">
                      <h3>{language.t("orchestra.atlas.v2.document.advisory")}</h3>
                      <span>{document().advisory.length + (document().unlinkedAdvisory?.length ?? 0)}</span>
                    </div>
                    <p class="atv-note atv-rule-explanation">{language.t("orchestra.atlas.ownership.document.advisoryNote")}</p>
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
                            <p dir="auto">{rule.claim}</p>
                            <p class="atv-note">{language.t("orchestra.atlas.workspace.unlinkedAdvisory")}</p>
                            <code dir="ltr">{rule.id}</code>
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
          <div class="atv-ownership-overview">
            <section class="atv-margin-section atk-ownership-responsibility">
              <h2>
                <Icon name="agents" />
                {language.t("orchestra.atlas.knowledge.responsibility")}
              </h2>
              <p class="atv-note">{language.t("orchestra.atlas.knowledge.responsibilityNote")}</p>
              <For each={props.owners} fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.owner.missing")}</p>}>
                {(owner) => (
                  <div class="atk-owner-declaration">
                    <strong><bdi>{owner.name}</bdi></strong>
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
                      <dd dir="auto">{territory().name}</dd>
                      <dt>{language.t("orchestra.atlas.v2.territory.criticality")}</dt>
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
                    <strong><bdi>{policy().label}</bdi></strong>
                    <Show when={policy().source}>
                      {(source) => <SourceLink source={source()} onOpen={props.onOpenSource} />}
                    </Show>
                  </div>
                )}
              </Show>
            </section>
          </div>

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

      <section class="atv-margin-section atv-ownership-evidence">
        <h2>{language.t("orchestra.atlas.v2.document.evidence")}</h2>
        <ReadContext read={props.read} onOpenSource={props.onOpenSource} />
        <dl class="atv-evidence-status">
          {evidenceRow(language.t("orchestra.atlas.v2.document.publication"), props.publication)}
          {evidenceRow(language.t("orchestra.atlas.v2.document.delivery"), props.delivery)}
        </dl>
        <p class="atv-note">{language.t("orchestra.atlas.v2.document.evidenceNote")}</p>
      </section>
    </div>
  )
}
