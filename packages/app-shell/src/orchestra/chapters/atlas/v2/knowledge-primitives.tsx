import { For, Show, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"
import type { AtlasViewProps } from "../views"
import { Icon } from "../kit/chips"
import type { AtlasIconName } from "../kit/icons"
import { knowledgeAuthorityLabel, knowledgeState } from "./knowledge-data"
import { FactConfidence } from "./fact-confidence"
import type { AtlasSourceReference } from "./types"
import { OriginalContentTranslation } from "./original-content-translation"
import type { OriginalContentSource } from "./original-content-translation-data"
import "./atlas-v2.css"
import "./knowledge.css"

export type AtlasKnowledgeViewProps = AtlasViewProps & {
  onOpenFact: (key: string) => void
  onOpenSource?: (source: AtlasSourceReference) => void
  onSelect?: (id: string) => void
}

export function KnowledgeHeader(props: {
  eyebrow?: string
  title: string
  description?: string
  icon?: AtlasIconName
  actions?: JSX.Element
}) {
  return (
    <header class="atk-heading" data-has-icon={!!props.icon || undefined}>
      <div class="atk-heading-main">
        <Show when={props.icon}>
          {(name) => <span class="atk-heading-icon"><Icon name={name()} /></span>}
        </Show>
        <div>
          <Show when={props.eyebrow}>
            <span class="atv-eyebrow">{props.eyebrow}</span>
          </Show>
          <h1>{props.title}</h1>
          <Show when={props.description}><p>{props.description}</p></Show>
        </div>
      </div>
      <Show when={props.actions}>
        <div class="atk-heading-actions">{props.actions}</div>
      </Show>
    </header>
  )
}

export function KnowledgeEmpty(props: {
  title: string
  description?: string
  icon?: AtlasIconName
  action?: JSX.Element
}) {
  return (
    <div class="atk-empty" role="status">
      <span class="atk-empty-icon">
        <Icon name={props.icon ?? "fact"} />
      </span>
      <h2>{props.title}</h2>
      <Show when={props.description}>
        <p>{props.description}</p>
      </Show>
      {props.action}
    </div>
  )
}

export function RecordedContentNote(props: { content?: OriginalContentSource }) {
  const language = useLanguage()
  const [state, setState] = createStore({ open: false, translation: false })
  return (
    <details class="atk-source-language" data-atlas-original-content onToggle={(event) => {
      setState("open", event.currentTarget.open)
      if (!event.currentTarget.open) setState("translation", false)
    }}>
      <summary>
        <Icon name="info" />
        {language.t("orchestra.atlas.knowledge.sourceLanguage")}
      </summary>
      <p>{language.t("orchestra.atlas.knowledge.sourceLanguageNote")}</p>
      <Show when={props.content?.text.trim()}>
        <details class="atk-translation-options" data-atlas-translation-options open={state.translation}
          onToggle={(event) => setState("translation", event.currentTarget.open)}>
          <summary>{language.t("orchestra.atlas.knowledge.translationOpen")}</summary>
          <Show when={state.open && state.translation && props.content}>
            {(content) => <OriginalContentTranslation content={content()} />}
          </Show>
        </details>
      </Show>
    </details>
  )
}

export function KnowledgeFactRow(props: {
  fact: AtlasFact
  held?: boolean
  selected?: boolean
  onOpen: (key: string) => void
  extra?: JSX.Element
}) {
  const language = useLanguage()
  const state = () => knowledgeState(props.fact)
  return (
    <div class="atk-fact-row" classList={{ "is-selected": !!props.selected }} data-fact-key={props.fact.key}>
      <button
        type="button"
        class="atk-fact-open"
        onClick={() => props.onOpen(props.fact.key)}
        aria-label={language.t("orchestra.atlas.v2.fact.open", { claim: props.fact.claim })}
      >
        <span class="atk-fact-mark" data-tier={props.fact.tier}>
          <Icon name={props.fact.tier === "T0" || props.fact.tier === "T1" ? "shield" : "fact"} />
        </span>
        <span class="atk-fact-copy">
          <span class="atk-fact-meta">
            <span class="atk-tier">{props.fact.tier || "—"}</span>
            <span class="atk-state" data-state={state()}>
              {language.t(knowledgeAuthorityLabel(props.fact))}
            </span>
            <Show when={props.held}>
              <span class="atk-state" data-state="held">
                <Icon name="clock" />
                {language.t("orchestra.atlas.knowledge.held")}
              </span>
            </Show>
          </span>
          <strong dir="auto">{props.fact.claim || language.t("orchestra.atlas.knowledge.noClaim")}</strong>
          <FactConfidence fact={props.fact} compact />
          <span class="atk-fact-path">
            <Icon name="code" />
            <code dir="ltr" title={props.fact.file || props.fact.anchor?.qualifiedPath || undefined}>{props.fact.file || props.fact.anchor?.qualifiedPath || "—"}</code>
          </span>
        </span>
        <Icon name="arrow" />
      </button>
      <Show when={props.extra}>
        <div class="atk-fact-extra">{props.extra}</div>
      </Show>
    </div>
  )
}

export function KnowledgeStats(props: { items: readonly { label: string; value: number; tone?: string }[] }) {
  return (
    <dl class="atk-stats">
      <For each={props.items}>
        {(item) => (
          <div data-tone={item.tone}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        )}
      </For>
    </dl>
  )
}
