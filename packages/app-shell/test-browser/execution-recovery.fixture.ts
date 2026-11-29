import { Orchestra } from "@orchestra/client"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { Schema } from "effect"
import { createComponent, render } from "solid-js/web"
import { createEffect, createRoot, createSignal } from "solid-js"
import { createExecutionRecovery, type ExecutionRecoverySource } from "../src/context/execution-recovery"
import { solidDom } from "./solid-dom"

export function held(sessionID = "ses_a", attemptID = "attempt_a") {
  return Schema.decodeUnknownSync(SessionRecovery.Status)({
    sessionID, state: "held", wakePending: true,
    attempt: { id: attemptID, phase: "held", step: 2, terminal: false, startedAt: 1, dispatchedAt: 2,
      reason: "provider-dispatch-without-receipt", tools: [
        { callID: "call_a", name: "write", executor: "orchestra", outcome: "unknown" },
        { callID: "call_b", name: "external_action", executor: "host", outcome: "unknown" },
        { callID: "call_recorded", name: "read", executor: "orchestra", outcome: "succeeded", source: "runtime", evidence: "Read receipt" },
      ] },
  })
}

export function resolved(status: SessionRecovery.Status, review: SessionRecovery.Reconcile) {
  const attempt = {
    ...status.attempt, phase: "resolved", resolution: review.action, note: review.note, finishedAt: 3,
    tools: status.attempt!.tools.map((tool) => {
      const receipt = review.tools.find((item) => item.callID === tool.callID)
      return receipt ? { ...tool, ...receipt, source: "operator" } : tool
    }),
  }
  return Schema.decodeUnknownSync(SessionRecovery.Status)({
    sessionID: status.sessionID, state: review.action === "summarize" ? "pending" : "idle", wakePending: false,
    ...(review.action === "summarize" ? { continuation: { step: 1, terminal: true } } : {}), attempt, review: attempt,
  })
}

type Read = { request: Request; response: PromiseWithResolvers<Response> }

export function fixture() {
  const calls: Read[] = []
  const waiters = new Map<number, (request: Read) => void>()
  const confirmed: string[] = []
  const fetcher = (request: RequestInfo | URL, options?: RequestInit) => {
    const call = { request: new Request(request, options), response: Promise.withResolvers<Response>() }
    calls.push(call)
    waiters.get(calls.length - 1)?.(call)
    waiters.delete(calls.length - 1)
    // Deliberately leave late responses deliverable after abort, to exercise the controller's ownership fence.
    return call.response.promise
  }
  const client = (baseUrl: string) => Orchestra.make({ baseUrl, fetch: fetcher as typeof fetch })
  const api = client("https://recovery.invalid")
  const [source, setSource] = createSignal<ExecutionRecoverySource | undefined>({
    owner: api, api: api.sessions, sessionID: "ses_a", connectionEpoch: 0, status: "idle",
  })
  const root = createRoot((dispose) => ({
    dispose,
    controller: createExecutionRecovery({ source, onReconciled: (sessionID) => confirmed.push(sessionID) }),
  }))
  return {
    ...root, calls, confirmed, source,
    request(index: number) {
      return calls[index] ? Promise.resolve(calls[index]!) : new Promise<Read>((resolve) => waiters.set(index, resolve))
    },
    select(sessionID: string) { setSource((value) => value && { ...value, sessionID }) },
    reconnect() { setSource((value) => value && { ...value, connectionEpoch: value.connectionEpoch + 1 }) },
    status(status: string) { setSource((value) => value && { ...value, status }) },
    replaceServer() {
      const api = client("https://replacement.invalid")
      setSource((value) => value && { ...value, owner: api, api: api.sessions })
    },
    disconnect() { setSource(undefined) },
  }
}

export function answer(call: Read, status: SessionRecovery.Status) {
  call.response.resolve(Response.json({ data: Schema.encodeSync(SessionRecovery.Status)(status) }))
}

export function observe(check: () => boolean) {
  return new Promise<void>((resolve) => createRoot((dispose) => createEffect(() => {
    if (!check()) return
    dispose()
    resolve()
  })))
}

export function completeReview(control: ReturnType<typeof fixture>) {
  control.controller.setOutcome("call_a", "unknown")
  control.controller.setEvidence("call_a", "The remote system is unavailable; the write cannot be verified.")
  control.controller.setOutcome("call_b", "failed")
  control.controller.setEvidence("call_b", "The external audit log records a refusal.")
  control.controller.setNote("Reviewed the available logs; the first call remains uncertain.")
}

export async function mount(control: ReturnType<typeof fixture>, locale: "en" | "br") {
  const panel: typeof import("../src/pages/session/timeline/execution-recovery-notice") = await import(solidDom("../src/pages/session/timeline/execution-recovery-notice.tsx", import.meta.dir))
  const language: typeof import("../src/context/language") = await import(solidDom("../src/context/language.tsx", import.meta.dir))
  const platform: typeof import("../src/context/platform") = await import(solidDom("../src/context/platform.tsx", import.meta.dir))
  await language.loadLocaleDict(locale)
  const host = document.body.appendChild(document.createElement("div"))
  function Content() {
    language.useLanguage().setLocale(locale)
    return createComponent(panel.ExecutionRecoveryPanel, { controller: control.controller })
  }
  const dispose = render(() => createComponent(platform.PlatformProvider, {
    value: { platform: "web", openExternal() {}, restart: async () => {}, notify: async () => {} },
    get children() { return createComponent(language.LanguageProvider, {
      locale, get children() { return createComponent(Content, {}) },
    }) },
  }), host)
  return {
    host,
    button(label: string) {
      const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === label)
      if (!button) throw new Error(`Missing recovery action: ${label}`)
      return button
    },
    field(label: string, root: ParentNode = host) {
      const field = [...root.querySelectorAll("label")].find((field) => field.textContent?.trim().startsWith(label))
        ?.querySelector<HTMLTextAreaElement | HTMLSelectElement>("textarea, select")
      if (!field) throw new Error(`Missing recovery field: ${label}`)
      return field
    },
    dispose() { dispose(); host.remove() },
  }
}

export function enter(field: HTMLTextAreaElement | HTMLSelectElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }))
}
