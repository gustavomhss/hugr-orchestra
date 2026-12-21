import { For, Show } from "solid-js"
import type { PermissionRequest } from "@/v2-types"
import { Button } from "@orchestra/ui/button"
import { DockPrompt } from "@orchestra/session-ui/dock-prompt"
import { Icon } from "@orchestra/ui/icon"
import { useLanguage } from "@/context/language"
import { useSync } from "@/context/sync"
import { agentLabel } from "@/pages/session/timeline/orchestra-turn"
import { alwaysScope } from "./session-permission-scope"

export function SessionPermissionDock(props: {
  request: PermissionRequest
  responding: boolean
  onDecide: (response: "once" | "always" | "reject") => void
  onStop: () => void
}) {
  const language = useLanguage()
  const sync = useSync()

  const workflow = () => props.request.permission === "workflow_approval" && props.request.metadata?.nativeSafety === true
  const toolTitle = () => {
    if (workflow()) return language.t("orchestra.workflows.type.human")
    const key = `settings.permissions.tool.${props.request.permission}.title`
    const value = language.t(key as Parameters<typeof language.t>[0])
    if (value === key) return props.request.permission
    return value
  }

  const toolDescription = () => {
    const key = `settings.permissions.tool.${props.request.permission}.description`
    const value = language.t(key as Parameters<typeof language.t>[0])
    if (value === key) return ""
    return value
  }

  // The seat that asked is the owner of the request's session; a subagent's request names the subagent.
  const askedBy = () => agentLabel(sync().data.session.find((item) => item.id === props.request.sessionID)?.agent)

  // Each Relay approval needs a fresh reply, even when other requests may be remembered.
  const relayAsk = () => workflow() || props.request.metadata?.action === "relay_hook"
  const relayMessage = () => {
    const message = props.request.metadata?.message
    return relayAsk() && typeof message === "string" ? message : ""
  }

  const scope = () => (relayAsk() ? undefined : alwaysScope(props.request.always))

  return (
    <DockPrompt
      kind="permission"
      header={
        <div data-slot="permission-row" data-variant="header">
          <span data-slot="permission-icon">
            <Icon name="warning" size="normal" />
          </span>
          <div data-slot="permission-header-title">{language.t("notification.permission.title")}</div>
        </div>
      }
      footer={
        <>
          <Button variant="ghost" size="normal" data-action="prompt-stop-run" onClick={() => props.onStop()}>
            {language.t("orchestra.chat.stop")}
          </Button>
          <div data-slot="permission-footer-actions" aria-busy={props.responding}>
            <Button variant="ghost" size="normal" onClick={() => props.onDecide("reject")} disabled={props.responding}>
              {language.t("ui.permission.deny")}
            </Button>
            <Show when={scope()}>
              <Button
                variant="secondary"
                size="normal"
                onClick={() => props.onDecide("always")}
                disabled={props.responding}
              >
                {language.t("orchestra.chat.permission.allowProject")}
              </Button>
            </Show>
            <Button variant="primary" size="normal" onClick={() => props.onDecide("once")} disabled={props.responding}>
              {language.t("ui.permission.allowOnce")}
            </Button>
          </div>
        </>
      }
    >
      <Show when={askedBy()}>
        {(agent) => (
          <div data-slot="permission-row">
            <span data-slot="permission-spacer" aria-hidden="true" />
            <div data-slot="permission-hint">{language.t("orchestra.chat.permission.askedBy", { agent: agent() })}</div>
          </div>
        )}
      </Show>

      <Show when={relayMessage()}>
        <div data-slot="permission-row">
          <span data-slot="permission-spacer" aria-hidden="true" />
          <div data-slot="permission-hint" dir="auto">{relayMessage()}</div>
        </div>
      </Show>

      <div data-slot="permission-row">
        <span data-slot="permission-spacer" aria-hidden="true" />
        <div data-slot="permission-hint">
          {toolTitle()}
          <Show when={toolDescription()}>{` · ${toolDescription()}`}</Show>
        </div>
      </div>

      <Show when={props.request.patterns.length > 0}>
        <div data-slot="permission-row">
          <span data-slot="permission-spacer" aria-hidden="true" />
          <div>
            <div data-slot="permission-hint">{language.t("orchestra.chat.permission.requested")}</div>
            <div data-slot="permission-patterns">
              <For each={props.request.patterns}>
                {(pattern) => (
                  <code dir="ltr" class="text-12-regular text-text-base whitespace-pre-wrap [overflow-wrap:anywhere]">{pattern}</code>
                )}
              </For>
            </div>
          </div>
        </div>
      </Show>

      <Show when={scope()}>
        {(value) => (
          <div data-slot="permission-row">
            <span data-slot="permission-spacer" aria-hidden="true" />
            <div data-slot="permission-hint">
              {language.t(
                value() === "any"
                  ? "orchestra.chat.permission.scope.any"
                  : value() === "pattern"
                    ? "orchestra.chat.permission.scope.pattern"
                    : "orchestra.chat.permission.scope.exact",
                { tool: toolTitle() },
              )}
            </div>
          </div>
        )}
      </Show>
    </DockPrompt>
  )
}
