import { Show } from "solid-js"
import { useLanguage } from "../../../context/language"
import { useServerSync } from "../../../context/server-sync"

export function HistoryRecoveryNotice(props: { sessionID: string | undefined }) {
  const sync = useServerSync()
  const language = useLanguage()
  const state = () => props.sessionID ? sync().session.resyncState(props.sessionID) : undefined
  return <Show when={state()}>{(current) => (
    <div role={current().status === "failed" ? "alert" : "status"} data-slot="session-history-recovery"
      class="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-v2-border-border-muted p-3 bg-v2-background-bg-base text-v2-text-text-base text-sm leading-relaxed shadow-sm">
      <span class="min-w-0 flex-[1_1_10rem] break-words">{language.t(current().status === "failed" ? "session.history.failed" : "session.history.recovering")}</span>
      <Show when={current().status === "failed"}>
        <button type="button" class="min-h-8 max-w-full rounded px-2 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus" onClick={() => {
          const id = props.sessionID
          if (id) void sync().session.retryResync(id)
        }}>{language.t("session.history.retry")}</button>
      </Show>
    </div>
  )}</Show>
}
