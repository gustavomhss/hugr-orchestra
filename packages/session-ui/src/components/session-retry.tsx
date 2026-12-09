import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js"
import type { SessionStatusEvent } from "@orchestra/schema/session-status-event"
import { useI18n } from "@orchestra/ui/context/i18n"
import { Card } from "@orchestra/ui/card"
import { Spinner } from "@orchestra/ui/spinner"

type SessionStatus = typeof SessionStatusEvent.Info.Encoded

export function SessionRetry(props: { status: SessionStatus; show?: boolean }) {
  const i18n = useI18n()
  const retry = createMemo(() => {
    if (props.status.type !== "retry") return
    return props.status
  })
  const [seconds, setSeconds] = createSignal(0)
  createEffect(
    on(retry, (current) => {
      if (!current) return
      const update = () => {
        const next = retry()?.next
        if (!next) return
        setSeconds(Math.round((next - Date.now()) / 1000))
      }
      update()
      const timer = setInterval(update, 1000)
      onCleanup(() => clearInterval(timer))
    }),
  )
  const message = createMemo(() => {
    const current = retry()
    if (!current) return ""
    if (current.message.includes("exceeded your current quota") && current.message.includes("gemini")) {
      return i18n.t("ui.sessionTurn.retry.geminiHot")
    }
    if (current.message.length > 80) return current.message.slice(0, 80) + "..."
    return current.message
  })
  const truncated = createMemo(() => {
    const current = retry()
    if (!current) return false
    return current.message.length > 80
  })
  const info = createMemo(() => {
    const current = retry()
    if (!current) return ""
    const count = Math.max(0, seconds())
    const delay = count > 0 ? i18n.t("ui.sessionTurn.retry.inSeconds", { seconds: count }) : ""
    const retrying = i18n.t("ui.sessionTurn.retry.retrying")
    const line = [retrying, delay].filter(Boolean).join(" ")
    if (!line) return i18n.t("ui.sessionTurn.retry.attempt", { attempt: current.attempt })
    return i18n.t("ui.sessionTurn.retry.attemptLine", { line, attempt: current.attempt })
  })

  return (
    <Show when={retry() && (props.show ?? true)}>
      <div data-slot="session-turn-retry">
        <Card variant="error" class="error-card">
          <div class="flex items-start gap-2">
            <Spinner class="size-4 shrink-0 mt-0.5" />
            <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <Show when={truncated()} fallback={<div data-slot="session-turn-retry-message" dir="auto">{message()}</div>}>
                <details class="min-w-0">
                  <summary data-slot="session-turn-retry-message" dir="auto" class="cursor-pointer rounded-sm whitespace-normal focus-visible:outline-2 focus-visible:outline-border-interactive-base">{message()}</summary>
                  <div dir="auto" class="mt-2 max-h-48 overflow-auto overscroll-contain whitespace-pre-wrap break-words rounded-md border border-border-weaker-base p-2 text-12-regular" tabIndex={0}>{retry()?.message}</div>
                </details>
              </Show>
              <Show when={info()}>{(line) => <div data-slot="session-turn-retry-info" class="tabular-nums" dir="auto">{line()}</div>}</Show>
            </div>
          </div>
        </Card>
      </div>
    </Show>
  )
}
