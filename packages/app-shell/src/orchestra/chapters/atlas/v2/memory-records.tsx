import { For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import type { AtlasMemoryPr, AtlasMemoryRule } from "../atlas-model"
import { Icon } from "../kit/chips"

export function AtlasMemoryPullRequests(props: { records: readonly AtlasMemoryPr[] }) {
  const language = useLanguage()
  return (
    <section class="atk-pr-history" data-empty={!props.records.length}>
      <div class="atk-section-title">
        <h2>{language.t("orchestra.atlas.knowledge.prHistory")}</h2>
        <span>{props.records.length}</span>
      </div>
      <Show when={props.records.length}>
        <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.prHistoryNote")}</p>
      </Show>
      <For
        each={props.records.toReversed()}
        fallback={<p class="atk-inline-empty" role="status">{language.t("orchestra.atlas.knowledge.prHistoryEmpty")}</p>}
      >
        {(record) => (
          <details class="atk-pr-record">
            <summary>
              <Icon name="branch" />
              <strong dir="auto" title={record.title || record.prId}>{record.title || record.prId}</strong>
              <Show when={record.title}>
                <code dir="ltr">{record.prId}</code>
              </Show>
              <Icon name="chev" />
            </summary>
            <div>
              <h3>{language.t("orchestra.atlas.knowledge.prDecisions")}</h3>
              <For
                each={record.decisions}
                fallback={<p class="atv-muted">{language.t("orchestra.atlas.knowledge.recordNoText")}</p>}
              >
                {(line) => <p dir="auto">{line}</p>}
              </For>
              <h3>{language.t("orchestra.atlas.knowledge.prOutcomes")}</h3>
              <For
                each={record.reviewOutcomes}
                fallback={<p class="atv-muted">{language.t("orchestra.atlas.knowledge.recordNoText")}</p>}
              >
                {(line) => <p dir="auto">{line}</p>}
              </For>
            </div>
          </details>
        )}
      </For>
    </section>
  )
}

export function AtlasMemoryRuleContent(props: { text: string; scope: string; grounding?: string }) {
  const language = useLanguage()
  return (
    <>
      <p dir="auto">{props.text}</p>
      <small class="atk-rule-scope">
        {language.t("orchestra.atlas.activity.recordedScope")}
        <code dir="ltr">{props.scope}</code>
      </small>
      <Show when={props.grounding}>
        <small dir="auto">{props.grounding}</small>
      </Show>
    </>
  )
}

export function AtlasMemoryOtherRules(props: { rules: readonly AtlasMemoryRule[] }) {
  const language = useLanguage()
  return (
    <Show when={props.rules.length}>
      <details class="atk-other-rules">
        <summary>
          {language.t("orchestra.atlas.knowledge.otherRules")}
          <span>{props.rules.length}</span>
          <Icon name="chev" />
        </summary>
        <p class="atk-section-description">{language.t("orchestra.atlas.knowledge.otherRulesNote")}</p>
        <For each={props.rules}>
          {(rule) => (
            <div class="atk-memory-rule">
              <AtlasMemoryRuleContent text={rule.rule} scope={rule.scope} grounding={rule.grounding} />
            </div>
          )}
        </For>
      </details>
    </Show>
  )
}
