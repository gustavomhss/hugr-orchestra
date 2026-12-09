import { For, Show } from "solid-js"
import type { Agent } from "@/v2-wire"
import type { AgentFileInfo } from "@/v2-types"
import { useLanguage } from "@/context/language"
import { agentRole } from "./agents-roster"
import { AgentIcon } from "./agents-icon"

export function AgentProfile(props: {
  agent: Agent
  modelName?: string
  modelIssue?: string
  file?: AgentFileInfo
  fileReady: boolean
  fileLoading: boolean
  onConfigure: () => void
  onCapability: (tab: "tools" | "toolkit" | "skills" | "memory") => void
}) {
  const language = useLanguage()
  const source = () =>
    language.t(
      props.fileReady
        ? props.file?.system
          ? "orchestra.agents.prompt.custom"
          : "orchestra.agents.prompt.builtin"
        : props.fileLoading
          ? "orchestra.agents.loadingFile"
          : "orchestra.agents.sourceUnknown",
    )
  return (
    <div class="agent-profile">
      <p class="agent-profile-description" dir="auto">
        {props.agent.description ?? language.t("orchestra.agents.noDescription")}
      </p>
      <section class="agent-group" aria-labelledby="agent-profile-configuration">
        <div class="agent-group-head">
          <h3 id="agent-profile-configuration" class="mx-section">
            {language.t("orchestra.agents.tab.configuration")}
          </h3>
          <button type="button" class="mx-link" onClick={props.onConfigure}>
            {language.t("orchestra.agents.editSettings")}
            <AgentIcon name="arrow" />
          </button>
        </div>
        <dl class="agent-facts">
          <div>
            <dt>{language.t("orchestra.agents.model")}</dt>
            <dd>
              <bdi>{props.modelName ?? props.agent.model?.modelID ?? language.t("orchestra.agents.defaultModel")}</bdi>
            </dd>
          </div>
          <div>
            <dt>{language.t("orchestra.agents.execution")}</dt>
            <dd>
              {props.agent.engine === "claude-code"
                ? language.t("orchestra.agents.engine.claude")
                : props.agent.engine === "orchestra"
                  ? language.t("orchestra.agents.engine.orchestra")
                  : props.agent.engine ?? language.t("orchestra.agents.engine.inherited")}
            </dd>
          </div>
          <div class="agent-fact-mode">
            <dt>{language.t("orchestra.agents.mode")}</dt>
            <dd>{language.t(`orchestra.agents.kind.${agentRole(props.agent)}`)}</dd>
          </div>
          <div>
            <dt>{language.t("orchestra.agents.steps")}</dt>
            <dd>
              {props.agent.steps === undefined
                ? language.t("orchestra.agents.stepsUnlimited")
                : language.t("orchestra.agents.stepsCount", { count: props.agent.steps })}
            </dd>
          </div>
          <div>
            <dt>{language.t("orchestra.agents.field.system")}</dt>
            <dd>{source()}</dd>
          </div>
          <div class="agent-fact-management">
            <dt>{language.t("orchestra.agents.management")}</dt>
            <dd>
              {language.t(
                props.agent.native === true
                  ? "orchestra.agents.native"
                  : props.agent.native === false
                    ? "orchestra.agents.configurable"
                    : "orchestra.agents.sourceUnknown",
              )}
            </dd>
          </div>
        </dl>
        <Show when={props.modelIssue}>
          <p class="agent-config-issue" role="status" dir="auto">
            {props.modelIssue}
          </p>
        </Show>
        <p class="mx-note">{language.t("orchestra.agents.profileNote")}</p>
      </section>
      <section class="agent-group" aria-labelledby="agent-profile-capabilities">
        <h3 id="agent-profile-capabilities" class="mx-section">
          {language.t("orchestra.agents.capabilities")}
        </h3>
        <div class="agent-capability-links">
          <For each={["tools", "skills", "toolkit", "memory"] as const}>
            {(tab) => (
              <button type="button" onClick={() => props.onCapability(tab)}>
                <AgentIcon name={tab} />
                <span>
                  <strong>{language.t(`orchestra.agents.tab.${tab}`)}</strong>
                  <small>{language.t(`orchestra.agents.summary.${tab}`)}</small>
                </span>
                <AgentIcon name="chevron" />
              </button>
            )}
          </For>
        </div>
      </section>
    </div>
  )
}

export function AgentPromptEditor(props: {
  file?: AgentFileInfo
  inherited: string
  system: string
  onChange: (value: string) => void
}) {
  const language = useLanguage()
  return (
    <div class="agent-prompt-editor">
      <div class="agent-group-head">
        <p class="mx-note" id="agent-prompt-note">
          {language.t("orchestra.agents.promptNote")}
        </p>
        <span class="agent-source">
          {language.t(
            props.system !== (props.file?.system ?? props.inherited)
              ? "orchestra.agents.prompt.draft"
              : props.file?.system
                ? "orchestra.agents.prompt.custom"
                : "orchestra.agents.prompt.builtin",
          )}
        </span>
      </div>
      <textarea
        name="system"
        class="agent-prompt"
        aria-label={language.t("orchestra.agents.field.system")}
        aria-describedby="agent-prompt-note"
        dir="auto"
        spellcheck={false}
        placeholder={language.t("orchestra.agents.prompt.placeholder")}
        value={props.system}
        onInput={(event) => props.onChange(event.currentTarget.value)}
      />
      <div class="agent-prompt-foot">
        <span class="mx-note agent-prompt-size">
          {language.t("orchestra.agents.prompt.size", {
            words: props.system.trim().split(/\s+/).filter(Boolean).length.toLocaleString(language.intl()),
            chars: props.system.length.toLocaleString(language.intl()),
          })}
        </span>
        <Show when={props.file?.system !== undefined}>
          <button type="button" class="mx-btn" disabled={props.system === ""} onClick={() => props.onChange("")}>
            {language.t("orchestra.agents.prompt.reset")}
          </button>
        </Show>
      </div>
      <Show when={props.file?.system !== undefined && props.system === ""}>
        <p class="mx-note" role="status">
          {language.t("orchestra.agents.prompt.resetNote")}
        </p>
      </Show>
    </div>
  )
}
