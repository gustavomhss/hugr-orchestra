import { For, Show } from "solid-js"
import type { SetStoreFunction } from "solid-js/store"
import type { Agent } from "@/v2-wire"
import { useLanguage } from "@/context/language"
import { AVATAR_LIBRARY } from "../avatars"
import { AGENT_MODES, configurableAgent, isMaestro, type AgentDraft, type ModelGroup } from "./agents-roster"
import { AgentIcon } from "./agents-icon"

export function AgentOverview(props: {
  agent: Agent
  draft: AgentDraft
  setDraft: SetStoreFunction<AgentDraft>
  models: readonly ModelGroup[]
  modelsStatus?: "pending" | "error" | "success"
  onRetryModels?: () => void
  onUpload: (file: File | undefined) => void
}) {
  const language = useLanguage()
  const maestro = isMaestro(props.agent)
  const knownModel = () =>
    props.models.flatMap((group) => group.models).find((model) => model.value === props.draft.model)
  const modelsReady = () => !props.modelsStatus || props.modelsStatus === "success"
  const modelIssue = () =>
    modelsReady() && props.draft.model && (knownModel()?.unavailable ?? (!knownModel() ? "unavailable" : undefined))
  return (
    <>
      <section class="agent-group" aria-labelledby="agent-settings-title">
        <div class="agent-group-head">
          <div>
            <h2 id="agent-settings-title" class="mx-section">
              {language.t("orchestra.agents.settingsTitle")}
            </h2>
            <p class="mx-note">{language.t("orchestra.agents.settingsNote")}</p>
          </div>
          <AgentIcon name="overview" />
        </div>
        <label class="mx-field">
          <span>{language.t("orchestra.agents.field.description")}</span>
          <textarea
            name="description"
            required
            rows={2}
            value={props.draft.description}
            dir="auto"
            onInput={(event) => props.setDraft("description", event.currentTarget.value)}
          />
        </label>
        <div class="mx-fields agent-fields-3">
          <label class="mx-field">
            <span id="agents-field-mode">{language.t("orchestra.agents.mode")}</span>
            <select
              name="mode"
              aria-labelledby="agents-field-mode"
              disabled={!configurableAgent(props.agent)}
              aria-describedby={!configurableAgent(props.agent) ? "agents-maestro-note" : undefined}
              onChange={(event) => props.setDraft("mode", AGENT_MODES[event.currentTarget.selectedIndex])}
            >
              <For each={AGENT_MODES}>
                {(mode) => (
                  <option value={mode} selected={props.draft.mode === mode}>
                    {language.t(`orchestra.agents.mode.${mode}`)}
                  </option>
                )}
              </For>
            </select>
          </label>
          <label class="mx-field">
            <span id="agents-field-model">{language.t("orchestra.agents.model")}</span>
            <select
              name="model"
              aria-labelledby="agents-field-model"
              aria-describedby={modelIssue() ? "agents-model-issue" : undefined}
              onChange={(event) => props.setDraft("model", event.currentTarget.value)}
            >
              <option value="" selected={props.draft.model === ""}>
                {language.t("orchestra.agents.choice.inherit")}
              </option>
              <Show when={props.draft.model && !knownModel()}>
                <option value={props.draft.model} dir="auto" selected disabled>
                  {modelsReady()
                    ? language.t("orchestra.agents.model.unavailable", { model: props.draft.model })
                    : props.draft.model}
                </option>
              </Show>
              <For each={props.models}>
                {(group) => (
                  <optgroup label={group.name} dir="auto">
                    <For each={group.models}>
                      {(model) => (
                        <option
                          value={model.value}
                          dir="auto"
                          selected={props.draft.model === model.value}
                          disabled={!modelsReady() || !!model.unavailable}
                        >
                          {model.unavailable
                            ? language.t(`orchestra.agents.model.${model.unavailable}`, {
                                model: model.label,
                              })
                            : model.label}
                        </option>
                      )}
                    </For>
                  </optgroup>
                )}
              </For>
            </select>
          </label>
          <label class="mx-field">
            <span>{language.t("orchestra.agents.steps")}</span>
            <input
              name="steps"
              type="number"
              dir="ltr"
              min="1"
              placeholder={language.t("orchestra.agents.field.stepsPlaceholder")}
              value={props.draft.steps}
              onInput={(event) => props.setDraft("steps", event.currentTarget.value)}
            />
          </label>
        </div>
        <Show when={!configurableAgent(props.agent)}>
          <p id="agents-maestro-note" class="mx-note">
            {language.t(maestro ? "orchestra.agents.maestroLocked" : "orchestra.agents.nativeLocked")}
          </p>
        </Show>
        <Show when={!modelsReady() || props.models.every((group) => group.models.length === 0)}>
          <p class="mx-note" role={props.modelsStatus === "error" ? "alert" : "status"}>
            {language.t(
              props.modelsStatus === "pending"
                ? "orchestra.agents.models.loading"
                : props.modelsStatus === "error"
                  ? "orchestra.agents.models.error"
                  : "orchestra.agents.models.empty",
            )}{" "}
            <Show when={props.modelsStatus === "error" && props.onRetryModels}>
              <button type="button" class="mx-link" onClick={() => props.onRetryModels?.()}>
                {language.t("orchestra.agents.retry")}
              </button>
            </Show>
          </p>
        </Show>
        <Show when={modelIssue()}>
          {(issue) => (
            <p id="agents-model-issue" class="mx-note" role="status">
              {language.t(`orchestra.agents.model.${issue()}`, { model: props.draft.model })}
            </p>
          )}
        </Show>
      </section>
      <section class="agent-group" aria-labelledby="agent-avatar-title">
        <div class="agent-group-head">
          <h2 id="agent-avatar-title" class="mx-section">
            {language.t("orchestra.agents.field.avatar")}
          </h2>
          <div class="agent-group-actions">
            <label class="mx-btn agents-avatar-upload">
              {language.t("orchestra.agents.avatar.upload")}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  props.onUpload(event.currentTarget.files?.[0])
                  event.currentTarget.value = ""
                }}
              />
            </label>
            <button
              type="button"
              class="mx-btn"
              disabled={props.draft.avatar === ""}
              onClick={() => props.setDraft("avatar", "")}
            >
              {language.t("orchestra.agents.avatar.none")}
            </button>
          </div>
        </div>
        <details class="agents-avatar-library">
          <summary>
            {language.t("orchestra.agents.avatar.choose")}
            <AgentIcon name="chevron" />
          </summary>
          <div class="agents-avatars" role="radiogroup" aria-label={language.t("orchestra.agents.avatar.library")}>
            <For each={AVATAR_LIBRARY}>
              {(item, index) => (
                <label class="agents-avatar-pick">
                  <input
                    type="radio"
                    name="avatar"
                    value={item.value}
                    checked={props.draft.avatar === item.value}
                    onChange={() => props.setDraft("avatar", item.value)}
                  />
                  <img
                    src={item.url}
                    alt={language.t("orchestra.agents.avatar.option", { index: index() + 1 })}
                    loading="lazy"
                  />
                </label>
              )}
            </For>
          </div>
        </details>
      </section>
    </>
  )
}
