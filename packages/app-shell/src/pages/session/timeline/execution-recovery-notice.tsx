import { createMemo, For, Show } from "solid-js"
import type { SessionRecovery } from "@orchestra/schema/session-recovery"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { createExecutionRecovery, type ExecutionRecoveryController } from "@/context/execution-recovery"

export function ExecutionRecoveryNotice(props: { sessionID: string | undefined }) {
  const sdk = useServerSDK()
  const sync = useServerSync()
  const source = createMemo(() => {
    const server = sdk()
    const sessionID = props.sessionID
    if (!sessionID || server.transportCurrent?.() === false) return
    return {
      owner: server, sessionID, api: server.orchestra.sessions,
      connectionEpoch: server.connectionEpoch?.() ?? 0,
      status: sync().session.data.session_status[sessionID]?.type ?? "idle",
    }
  })
  const controller = createExecutionRecovery({
    source,
    onReconciled: (sessionID) => { void sync().session.retryResync(sessionID) },
  })
  return <ExecutionRecoveryPanel controller={controller} />
}

export function ExecutionRecoveryPanel(props: { controller: ExecutionRecoveryController }) {
  const language = useLanguage()
  const state = props.controller.state
  const held = () => state.snapshot?.state === "held" && state.snapshot.attempt?.phase === "held" ? state.snapshot.attempt : undefined
  const outcome = (value: SessionRecovery.Outcome) => language.t({
    unknown: "session.execution.outcome.unknown",
    succeeded: "session.execution.outcome.succeeded",
    failed: "session.execution.outcome.failed",
  }[value] as "session.execution.outcome.unknown" | "session.execution.outcome.succeeded" | "session.execution.outcome.failed")
  return <Show when={state.error || held() || state.snapshot?.review}>
    <section data-slot="session-execution-recovery" aria-busy={state.loading || state.submitting} aria-label={language.t(held() ? "session.execution.title" : state.error ? "session.execution.loadFailed" : "session.execution.reviewed")}
      class="min-w-0 rounded-lg border border-v2-border-border-base bg-v2-background-bg-base p-3 text-sm leading-relaxed text-v2-text-text-base shadow-sm [overflow-wrap:anywhere]">
      <Show when={state.loading}>
        <p role="status" aria-live="polite">{language.t("session.execution.loading")}</p>
      </Show>
      <Show when={state.error}>
        <div role="alert" class="flex flex-wrap items-start justify-between gap-3">
          <p>{language.t(state.error === "submit" ? "session.execution.reviewFailed" : "session.execution.loadFailed")}</p>
          <button type="button" class="shrink-0 underline" disabled={state.loading || state.submitting}
            onClick={() => { void props.controller.refresh() }}>{language.t("session.execution.retry")}</button>
        </div>
      </Show>
      <Show when={held()}>{(attempt) => <div class="space-y-3">
        <h2 class="font-medium">{language.t("session.execution.title")}</h2>
        <p>{language.t("session.execution.description")}</p>
        <details>
          <summary class="cursor-pointer rounded py-1 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus">{language.t("session.execution.attempt")}</summary>
          <code class="block break-all rounded bg-v2-background-bg-layer-01 p-2" dir="ltr">{attempt().id}</code>
        </details>
        <form class="space-y-3" onSubmit={(event) => event.preventDefault()}>
          <fieldset disabled={state.loading || state.submitting || !!state.error} class="space-y-3">
            <For each={attempt().tools}>{(tool) => <div class="min-w-0 space-y-2 rounded-md border border-v2-border-border-base bg-v2-background-bg-layer-01 p-3" data-call-id={tool.callID}>
              <div class="font-medium break-all" dir="ltr">{tool.name}</div>
              <code class="block break-all text-xs text-v2-text-text-muted" dir="ltr">{tool.callID}</code>
              <Show when={tool.source === undefined} fallback={<div>
                <p>{outcome(tool.outcome)} · {language.t(tool.source === "operator" ? "session.execution.source.operator" : "session.execution.source.runtime")}</p>
                <Show when={tool.evidence}><p class="whitespace-pre-wrap break-words" dir="auto">{tool.evidence}</p></Show>
              </div>}>
                <label class="block space-y-1">
                  <span>{language.t("session.execution.observedOutcome")}</span>
                  <select required class="block min-w-0 w-full rounded border border-v2-border-border-base bg-v2-background-bg-base p-2 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
                    value={state.receipts.find((receipt) => receipt.callID === tool.callID)?.outcome ?? ""}
                    onChange={(event) => props.controller.setOutcome(tool.callID, event.currentTarget.value)}>
                    <option value="" disabled>{language.t("session.execution.chooseOutcome")}</option>
                    <option value="unknown">{outcome("unknown")}</option>
                    <option value="succeeded">{outcome("succeeded")}</option>
                    <option value="failed">{outcome("failed")}</option>
                  </select>
                </label>
                <label class="block space-y-1">
                  <span>{language.t("session.execution.evidence")}</span>
                  <textarea required maxLength={4000} rows={2} dir="auto"
                    class="block min-w-0 w-full rounded border border-v2-border-border-base bg-v2-background-bg-base p-2 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
                    value={state.receipts.find((receipt) => receipt.callID === tool.callID)?.evidence ?? ""}
                    onInput={(event) => props.controller.setEvidence(tool.callID, event.currentTarget.value)} />
                </label>
              </Show>
            </div>}</For>
            <p>{language.t("session.execution.evidenceHelp")}</p>
            <label class="block space-y-1">
              <span>{language.t("session.execution.note")}</span>
              <textarea required maxLength={4000} rows={3} dir="auto"
                class="block min-w-0 w-full rounded border border-v2-border-border-base bg-v2-background-bg-base p-2 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
                value={state.note} onInput={(event) => props.controller.setNote(event.currentTarget.value)} />
            </label>
          </fieldset>
          <p>{language.t("session.execution.actionsHelp")}</p>
          <div class="flex flex-wrap gap-3">
            <button type="button" class="min-h-9 max-w-full rounded border border-v2-border-border-base px-3 py-2 text-start whitespace-normal disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
              disabled={!props.controller.canSubmit()} onClick={() => { void props.controller.submit("stop") }}>
              {language.t("session.execution.stop")}
            </button>
            <button type="button" class="min-h-9 max-w-full rounded border border-v2-border-border-base px-3 py-2 text-start whitespace-normal disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
              disabled={!props.controller.canSubmit()} onClick={() => { void props.controller.submit("summarize") }}>
              {language.t("session.execution.summarize")}
            </button>
          </div>
          <Show when={state.submitting}><p role="status">{language.t("session.execution.saving")}</p></Show>
        </form>
      </div>}</Show>
      <Show when={state.snapshot?.review}>{(review) => <details class="mt-2" data-slot="session-execution-review">
        <summary class="cursor-pointer rounded py-2 font-medium focus-visible:outline-2 focus-visible:outline-v2-border-border-focus">{language.t("session.execution.reviewed")}</summary>
        <p>{language.t(review().resolution === "summarize" ? "session.execution.reviewedSummary" : "session.execution.reviewedStop")}</p>
        <p class="whitespace-pre-wrap break-words rounded border border-v2-border-border-muted p-2" dir="auto">{review().note}</p>
        <For each={review().tools}>{(tool) => <div class="mt-3 border-t border-v2-border-border-muted pt-2">
          <p class="break-all">{tool.name} · {outcome(tool.outcome)}</p>
          <p>{language.t(tool.source === "operator" ? "session.execution.source.operator" : "session.execution.source.runtime")}</p>
          <Show when={tool.evidence}><p class="whitespace-pre-wrap break-words" dir="auto">{tool.evidence}</p></Show>
        </div>}</For>
      </details>}</Show>
    </section>
  </Show>
}
