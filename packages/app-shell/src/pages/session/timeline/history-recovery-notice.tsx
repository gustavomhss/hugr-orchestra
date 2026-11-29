import { Show } from "solid-js"
import { useLanguage } from "../../../context/language"
import { useServerSync } from "../../../context/server-sync"

export function HistoryRecoveryNotice(props: { sessionID: string | undefined }) {
  const sync = useServerSync()
  const language = useLanguage()
  const state = () => props.sessionID ? sync().session.resyncState(props.sessionID) : undefined
  return <Show when={state()}>{(current) => (
    <div role="status" aria-live="polite" data-slot="session-history-recovery"
      class="absolute top-1 left-2 right-2 z-[65] flex items-center justify-between gap-2 rounded-lg p-2 bg-v2-background-bg-base text-v2-text-text-base text-sm shadow-sm">
      <span>{language.t(current().status === "failed" ? "session.history.failed" : "session.history.recovering")}</span>
      <Show when={current().status === "failed"}>
        <button type="button" class="shrink-0 underline" onClick={() => {
          const id = props.sessionID
          if (id) void sync().session.retryResync(id)
        }}>{language.t("session.history.retry")}</button>
      </Show>
    </div>
  )}</Show>
}
