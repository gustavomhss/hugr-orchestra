import { For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import type { AtlasFact } from "../atlas-model"
import { Icon } from "../kit/chips"
import type { AtlasIconName } from "../kit/icons"
import type { AtlasExplorerNode, AtlasOwnerDeclaration, AtlasReadView, AtlasSourceReference } from "./types"

const KINDS = {
  repo: "orchestra.atlas.v2.kind.repo",
  unit: "orchestra.atlas.v2.kind.unit",
  directory: "orchestra.atlas.v2.kind.directory",
  file: "orchestra.atlas.v2.kind.file",
} as const

const COVERAGE = {
  complete: "orchestra.atlas.v2.coverage.complete",
  partial: "orchestra.atlas.v2.coverage.partial",
  unknown: "orchestra.atlas.v2.coverage.unknown",
} as const

const DIMENSIONS = {
  universe: "orchestra.atlas.v2.coverage.universe",
  extraction: "orchestra.atlas.v2.coverage.extraction",
  traversal: "orchestra.atlas.v2.coverage.traversal",
  presentation: "orchestra.atlas.v2.coverage.presentation",
} as const

const DIMENSION_STATES = {
  complete: "orchestra.atlas.v2.coverage.state.complete",
  partial: "orchestra.atlas.v2.coverage.state.partial",
  unknown: "orchestra.atlas.v2.coverage.state.unknown",
} as const

export function nodeIcon(node: AtlasExplorerNode): AtlasIconName {
  if (node.kind === "repo") return "atlas"
  if (node.kind === "file") return "code"
  if (node.group === "docs") return "fact"
  if (node.group === "harness") return "shield"
  return "folder"
}

export function NodeKind(props: { node: AtlasExplorerNode }) {
  const language = useLanguage()
  return (
    <span class="atv-kind">
      <Icon name={nodeIcon(props.node)} />
      {language.t(KINDS[props.node.kind])}
    </span>
  )
}

export function SourceLink(props: { source: AtlasSourceReference; onOpen: (source: AtlasSourceReference) => void }) {
  const language = useLanguage()
  const pathLabel = () => !!props.source.path && props.source.label === props.source.path
  const label = () => (pathLabel() ? props.source.path?.split("/").at(-1) : undefined) || props.source.label
  const context = () => {
    if (!pathLabel()) return props.source.path
    const parts = props.source.path?.split("/").slice(0, -1) ?? []
    return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : parts.join("/") || "."
  }
  return (
    <button
      type="button"
      class="atv-source"
      title={props.source.path ?? props.source.label}
      aria-label={language.t("orchestra.atlas.v2.source.open", { name: props.source.label })}
      onClick={() => props.onOpen(props.source)}
    >
      <Icon name={props.source.kind === "code" ? "code" : "fact"} />
      <span>
        <strong>{label()}</strong>
        <Show when={context()}>
          <code class="atv-source-context">{context()}</code>
        </Show>
      </span>
      <Show when={props.source.revision}>
        <code class="atv-source-revision">{props.source.revision?.slice(0, 10)}</code>
      </Show>
      <Icon name="arrow" />
    </button>
  )
}

export function SourceList(props: {
  sources: readonly AtlasSourceReference[]
  onOpen: (source: AtlasSourceReference) => void
}) {
  const language = useLanguage()
  return (
    <div class="atv-source-list">
      <For each={props.sources} fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.sources.empty")}</p>}>
        {(source) => <SourceLink source={source} onOpen={props.onOpen} />}
      </For>
    </div>
  )
}

export function ReadContext(props: {
  read: AtlasReadView
  onOpenSource: (source: AtlasSourceReference) => void
  compact?: boolean
}) {
  const language = useLanguage()
  let details: HTMLDetailsElement | undefined
  const openSource = (source: AtlasSourceReference) => {
    if (props.compact && details) details.open = false
    props.onOpenSource(source)
  }
  return (
    <details
      class="atv-read-context"
      classList={{ "is-compact": props.compact }}
      data-coverage={props.read.coverage.classification}
      ref={details}
    >
      <summary title={props.compact ? language.t("orchestra.atlas.v2.read.details") : undefined}>
        <span class="atv-coverage">
          <Icon name={props.read.coverage.classification === "partial" ? "warning" : "info"} />
          {language.t(COVERAGE[props.read.coverage.classification])}
        </span>
        <span class="atv-read-revision">
          <Icon name="commit" />
          {props.read.revision?.slice(0, 12) ?? language.t("orchestra.atlas.v2.read.revisionMissing")}
        </span>
        <span class="atv-read-reveal">
          <Show when={!props.compact}>{language.t("orchestra.atlas.v2.read.details")}</Show>
          <Icon name="chev" />
        </span>
      </summary>
      <div class="atv-read-body">
        <Show when={props.read.coverage.summary}>
          <p>{props.read.coverage.summary}</p>
        </Show>
        <dl class="atv-coverage-grid">
          <For each={props.read.coverage.details}>
            {(detail) => (
              <div>
                <dt>
                  {language.t(DIMENSIONS[detail.dimension])}
                  <span class="atv-dimension-state" data-state={detail.classification}>
                    {language.t(DIMENSION_STATES[detail.classification])}
                  </span>
                </dt>
                <dd>{detail.detail}</dd>
              </div>
            )}
          </For>
        </dl>
        <p class="atv-note">{language.t("orchestra.atlas.v2.coverage.note")}</p>
        <dl class="atv-read-identities">
          <div>
            <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
            <dd>
              <code>{props.read.manifestId ?? language.t("orchestra.atlas.v2.read.manifestMissing")}</code>
            </dd>
          </div>
          <div>
            <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
            <dd>
              <code>{props.read.revision ?? language.t("orchestra.atlas.v2.read.revisionMissing")}</code>
            </dd>
          </div>
        </dl>
        <p class="atv-note">
          {language.t(
            props.read.consistency === "coherent"
              ? "orchestra.atlas.v2.read.coherent"
              : props.read.consistency === "mixed"
                ? "orchestra.atlas.v2.read.mixed"
                : "orchestra.atlas.v2.read.unknown",
          )}
        </p>
        <SourceList sources={props.read.sources} onOpen={openSource} />
      </div>
    </details>
  )
}

export function OwnerRead(props: {
  owners: readonly AtlasOwnerDeclaration[]
  policy?: { label: string; source?: AtlasSourceReference }
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const language = useLanguage()
  return (
    <div class="atv-owner-read">
      <dl>
        <div>
          <dt>{language.t("orchestra.atlas.v2.owner")}</dt>
          <dd>
            <For
              each={props.owners}
              fallback={<span class="atv-muted">{language.t("orchestra.atlas.v2.owner.missing")}</span>}
            >
              {(owner) => (
                <span class="atv-owner-name">
                  <Icon name="agents" />
                  {owner.name}
                  <Show when={owner.source}>
                    {(source) => (
                      <button
                        type="button"
                        class="atv-inline-icon"
                        aria-label={language.t("orchestra.atlas.v2.source.open", { name: source().label })}
                        onClick={() => props.onOpenSource(source())}
                      >
                        <Icon name="external" />
                      </button>
                    )}
                  </Show>
                </span>
              )}
            </For>
          </dd>
        </div>
        <div>
          <dt>{language.t("orchestra.atlas.v2.policy")}</dt>
          <dd>
            <Show
              when={props.policy}
              fallback={<span class="atv-muted">{language.t("orchestra.atlas.v2.policy.missing")}</span>}
            >
              {(policy) => (
                <span>
                  {policy().label}
                  <Show when={policy().source}>
                    {(source) => (
                      <button
                        type="button"
                        class="atv-inline-icon"
                        aria-label={language.t("orchestra.atlas.v2.source.open", { name: source().label })}
                        onClick={() => props.onOpenSource(source())}
                      >
                        <Icon name="external" />
                      </button>
                    )}
                  </Show>
                </span>
              )}
            </Show>
          </dd>
        </div>
      </dl>
      <p class="atv-note">{language.t("orchestra.atlas.v2.owner.note")}</p>
    </div>
  )
}

export function FactList(props: { facts?: readonly AtlasFact[]; onOpen: (key: string) => void }) {
  const language = useLanguage()
  return (
    <div class="atv-fact-list">
      <Show when={props.facts} fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.facts.unavailable")}</p>}>
        {(facts) => (
          <For each={facts()} fallback={<p class="atv-muted">{language.t("orchestra.atlas.v2.facts.empty")}</p>}>
            {(fact) => (
              <button
                type="button"
                class="atv-fact"
                data-fact-key={fact.key}
                onClick={() => props.onOpen(fact.key)}
                aria-label={language.t("orchestra.atlas.v2.fact.open", { claim: fact.claim })}
              >
                <span class="atv-fact-heading">
                  <span class="atv-fact-authority">
                    {fact.tier}
                    <span>
                      {language.t(
                        fact.kind === "candidate"
                          ? "orchestra.atlas.v2.fact.candidate"
                          : fact.tier === "T2"
                            ? "orchestra.atlas.v2.fact.advisory"
                            : "orchestra.atlas.v2.fact.governing",
                      )}
                    </span>
                  </span>
                  <Icon name="arrow" />
                </span>
                <span class="atv-fact-claim">{fact.claim}</span>
                <span class="atv-fact-source">
                  <Icon name="code" />
                  <code>{fact.file}</code>
                </span>
                <Show when={fact.retired || fact.drift}>
                  <span class="atv-fact-status" data-state={fact.retired ? "retired" : "drift"}>
                    <Icon name={fact.retired ? "history" : "drift"} />
                    {language.t(fact.retired ? "orchestra.atlas.v2.fact.retired" : "orchestra.atlas.v2.fact.drift")}
                  </span>
                </Show>
              </button>
            )}
          </For>
        )}
      </Show>
    </div>
  )
}
