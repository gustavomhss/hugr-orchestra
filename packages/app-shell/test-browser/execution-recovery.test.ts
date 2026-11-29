import { expect, test } from "bun:test"
import { Schema } from "effect"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { answer, completeReview, enter, fixture, held, mount, observe, resolved } from "./execution-recovery.fixture"

test.each(["session", "server", "reconnect"] as const)("recovery read cannot cross a replaced %s owner", async (change) => {
  const control = fixture()
  try {
    const old = await control.request(0)
    if (change === "session") control.select("ses_b")
    if (change === "server") control.replaceServer()
    if (change === "reconnect") control.reconnect()
    const latest = await control.request(1)
    expect(old.request.signal.aborted).toBe(true)
    const current = held(change === "session" ? "ses_b" : "ses_a", "latest_attempt")
    answer(latest, current)
    await observe(() => control.controller.state.snapshot?.attempt?.id === "latest_attempt")
    answer(old, held())
    await old.response.promise
    await Promise.resolve()
    expect(control.controller.state.snapshot?.attempt?.id).toBe("latest_attempt")
    expect(control.confirmed).toEqual([])
  } finally { control.dispose() }
})

test("recovery A to B to A rejects the first A and refreshes again when session status changes", async () => {
  const control = fixture()
  try {
    const first = await control.request(0)
    control.select("ses_b")
    const second = await control.request(1)
    control.select("ses_a")
    const third = await control.request(2)
    answer(third, held("ses_a", "fresh_a"))
    await observe(() => control.controller.state.snapshot?.attempt?.id === "fresh_a")
    answer(first, held("ses_a", "stale_a"))
    second.response.reject(new Error("stale B failure"))
    await Promise.resolve()
    expect(control.controller.state.error).toBeUndefined()
    expect(control.controller.state.snapshot?.attempt?.id).toBe("fresh_a")
    control.status("busy")
    const statusRead = await control.request(3)
    answer(statusRead, { ...held(), state: "running", attempt: undefined })
    await observe(() => control.controller.state.snapshot?.state === "running")
    expect(control.controller.canSubmit()).toBe(false)
  } finally { control.dispose() }
})

test("a failed recovery read stays visible and only the explicit retry clears it", async () => {
  const control = fixture()
  try {
    const first = await control.request(0)
    first.response.resolve(new Response("unavailable", { status: 503 }))
    await observe(() => control.controller.state.error === "load")
    expect(control.controller.canSubmit()).toBe(false)
    const retry = control.controller.refresh()
    answer(await control.request(1), held())
    expect(await retry).toBe(true)
    expect(control.controller.state.error).toBeUndefined()
    expect(control.calls).toHaveLength(2)
  } finally { control.dispose() }
})

test("review sends only explicit unresolved receipts, keeps Unknown, and cannot submit twice", async () => {
  const control = fixture()
  try {
    answer(await control.request(0), held())
    await observe(() => control.controller.state.snapshot?.state === "held")
    expect(control.controller.state.receipts.map((item) => item.outcome)).toEqual(["", ""])
    expect(await control.controller.submit("summarize")).toBe(false)
    completeReview(control)
    expect(control.controller.canSubmit()).toBe(true)
    const submitted = control.controller.submit("summarize")
    const call = await control.request(1)
    expect(await control.controller.submit("stop")).toBe(false)
    expect(new URL(call.request.url).pathname).toBe("/api/session/ses_a/recovery/reconcile")
    const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
    expect(review.attemptID).toBe("attempt_a")
    expect(review.action).toBe("summarize")
    expect(review.tools.map((receipt) => [receipt.callID, receipt.outcome])).toEqual([["call_a", "unknown"], ["call_b", "failed"]])
    expect(review.tools.every((receipt) => receipt.evidence.trim().length > 0)).toBe(true)
    answer(call, resolved(held(), review))
    expect(await submitted).toBe(true)
    expect(control.controller.state.snapshot?.review?.tools[0]?.outcome).toBe("unknown")
    expect(control.controller.state.snapshot?.continuation?.terminal).toBe(true)
    expect(control.confirmed).toEqual(["ses_a"])
    expect(control.calls.map((call) => call.request.method)).toEqual(["GET", "POST"])
  } finally { control.dispose() }
})

test("an unconfirmed POST is never automatically retried and requires fresh status before resubmission", async () => {
  const control = fixture()
  try {
    answer(await control.request(0), held())
    await observe(() => control.controller.state.snapshot?.state === "held")
    completeReview(control)
    const submitted = control.controller.submit("stop")
    const call = await control.request(1)
    const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
    control.status("busy")
    control.status("idle")
    call.response.reject(new Error("connection lost after sending review"))
    expect(await submitted).toBe(false)
    expect(control.controller.state.error).toBe("submit")
    control.status("busy")
    expect(control.controller.state.error).toBe("submit")
    expect(control.controller.canSubmit()).toBe(false)
    expect(await control.controller.submit("stop")).toBe(false)
    expect(control.calls).toHaveLength(2)
    const refresh = control.controller.refresh()
    answer(await control.request(2), resolved(held(), review))
    expect(await refresh).toBe(true)
    expect(control.controller.state.snapshot?.review?.id).toBe("attempt_a")
    expect(control.controller.state.error).toBeUndefined()
    expect(control.calls.filter((call) => call.request.method === "POST")).toHaveLength(1)
  } finally { control.dispose() }
})

test("status changes during a confirmed review trigger one fresh read of a later held attempt", async () => {
  const control = fixture()
  try {
    answer(await control.request(0), held())
    await observe(() => control.controller.state.snapshot?.state === "held")
    completeReview(control)
    const submitted = control.controller.submit("stop")
    const call = await control.request(1)
    const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
    const accepted = resolved(held(), review)
    // The POST captured its result before a later admitted turn started and became held.
    control.status("busy")
    control.status("idle")
    expect(control.calls).toHaveLength(2)
    answer(call, accepted)
    expect(await submitted).toBe(true)
    answer(await control.request(2), { ...held("ses_a", "attempt_b"), review: accepted.review })
    await observe(() => control.controller.state.snapshot?.attempt?.id === "attempt_b")
    expect(control.controller.state.snapshot?.review?.id).toBe("attempt_a")
    expect(control.controller.state.note).toBe("")
    expect(control.controller.state.receipts.every((item) => item.outcome === "" && item.evidence === "")).toBe(true)
    expect(control.controller.canSubmit()).toBe(false)
    expect(control.calls.map((call) => call.request.method)).toEqual(["GET", "POST", "GET"])
    expect(control.confirmed).toEqual(["ses_a"])
  } finally { control.dispose() }
})

test("a replaced attempt clears review fields and the last accepted review cannot authorize the new attempt", async () => {
  const control = fixture()
  try {
    answer(await control.request(0), held())
    await observe(() => control.controller.state.snapshot?.state === "held")
    completeReview(control)
    const previous = resolved(held(), { attemptID: "attempt_a", action: "stop", note: "Previous review", tools: [] }).review
    const refresh = control.controller.refresh()
    answer(await control.request(1), { ...held("ses_a", "attempt_b"), review: previous })
    expect(await refresh).toBe(true)
    expect(control.controller.state.note).toBe("")
    expect(control.controller.state.receipts.every((item) => item.outcome === "" && item.evidence === "")).toBe(true)
    expect(control.controller.canSubmit()).toBe(false)
    completeReview(control)
    const submitted = control.controller.submit("stop")
    const call = await control.request(2)
    const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
    expect(review.attemptID).toBe("attempt_b")
    answer(call, resolved(held("ses_a", "attempt_b"), review))
    expect(await submitted).toBe(true)
  } finally { control.dispose() }
})

test.each(["reconnect", "dispose"] as const)("a pending review cannot publish after %s", async (change) => {
  const control = fixture()
  try {
    answer(await control.request(0), held())
    await observe(() => control.controller.state.snapshot?.state === "held")
    completeReview(control)
    const submitted = control.controller.submit("stop")
    const call = await control.request(1)
    const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
    control.status("busy")
    control.status("idle")
    if (change === "dispose") control.dispose()
    if (change === "reconnect") {
      control.reconnect()
      answer(await control.request(2), held("ses_a", "after_reconnect"))
      await observe(() => control.controller.state.snapshot?.attempt?.id === "after_reconnect")
    }
    expect(call.request.signal.aborted).toBe(true)
    answer(call, resolved(held(), review))
    expect(await submitted).toBe(false)
    expect(control.confirmed).toEqual([])
    expect(control.calls).toHaveLength(change === "reconnect" ? 3 : 2)
    if (change === "reconnect") expect(control.controller.state.snapshot?.attempt?.id).toBe("after_reconnect")
  } finally { control.dispose() }
})

test("a response for another session is refused rather than shown as recovery evidence", async () => {
  const control = fixture()
  try {
    answer(await control.request(0), held("ses_wrong"))
    await observe(() => control.controller.state.error === "load")
    expect(control.controller.state.snapshot).toBeUndefined()
    expect(control.controller.canSubmit()).toBe(false)
  } finally { control.dispose() }
})

for (const locale of ["en", "br"] as const) {
  test(`the actual recovery form ${locale} shows a read error and retries without a mutation`, async () => {
    const control = fixture()
    const view = await mount(control, locale)
    try {
      expect(view.host.querySelector('[data-slot="session-execution-recovery"]')).toBeNull()
      ;(await control.request(0)).response.resolve(new Response("unavailable", { status: 503 }))
      await observe(() => control.controller.state.error === "load")
      expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(locale === "en"
        ? "Could not check session recovery." : "Não foi possível verificar a recuperação da sessão.")
      view.button(locale === "en" ? "Refresh status" : "Atualizar status").click()
      answer(await control.request(1), held())
      await observe(() => !control.controller.state.loading)
      expect(view.host.querySelector('[role="alert"]')).toBeNull()
      expect(control.calls.map((call) => call.request.method)).toEqual(["GET", "GET"])
    } finally { view.dispose(); control.dispose() }
  })

  test(`the actual recovery form ${locale} requires manual evidence and retains the accepted review`, async () => {
    const control = fixture()
    const view = await mount(control, locale)
    const labels = locale === "en"
      ? { title: "Execution paused for review", stop: "Stop here", summarize: "Summarize reviewed evidence", outcome: "Observed result", evidence: "Evidence or remaining uncertainty", note: "Review note", reviewed: "Interrupted execution reviewed", unknown: "Unknown" }
      : { title: "Execução pausada para revisão", stop: "Parar aqui", summarize: "Resumir evidências revisadas", outcome: "Resultado observado", evidence: "Evidência ou incerteza restante", note: "Nota da revisão", reviewed: "Execução interrompida revisada", unknown: "Desconhecido" }
    try {
      answer(await control.request(0), held())
      await observe(() => control.controller.state.snapshot?.state === "held")
      expect(view.host.textContent).toContain(labels.title)
      expect(view.host.querySelectorAll("select")).toHaveLength(2)
      expect([...view.host.querySelectorAll("select")].map((field) => field.value)).toEqual(["", ""])
      expect(view.button(labels.stop).disabled).toBe(true)
      expect(view.button(labels.summarize).disabled).toBe(true)
      const first = view.host.querySelector('[data-call-id="call_a"]')!
      const second = view.host.querySelector('[data-call-id="call_b"]')!
      enter(view.field(labels.outcome, first), "unknown")
      enter(view.field(labels.evidence, first), "I cannot verify the external write.")
      enter(view.field(labels.note), "Checked the available evidence manually.")
      expect(view.button(labels.stop).disabled).toBe(true)
      enter(view.field(labels.outcome, second), "failed")
      enter(view.field(labels.evidence, second), "The service log confirms refusal.")
      expect(view.button(labels.stop).disabled).toBe(false)
      view.button(labels.stop).click()
      const call = await control.request(1)
      const review = Schema.decodeUnknownSync(SessionRecovery.Reconcile)(await call.request.json())
      expect(review.action).toBe("stop")
      expect(review.tools[0]?.outcome).toBe("unknown")
      expect(review.tools).toHaveLength(2)
      answer(call, resolved(held(), review))
      await observe(() => !control.controller.state.submitting)
      expect(view.host.querySelectorAll("textarea")).toHaveLength(0)
      expect(view.host.textContent).toContain(labels.reviewed)
      expect(view.host.textContent).toContain(labels.unknown)
      expect(view.host.textContent).toContain("I cannot verify the external write.")
      expect(control.calls.map((call) => new URL(call.request.url).pathname)).toEqual([
        "/api/session/ses_a/recovery", "/api/session/ses_a/recovery/reconcile",
      ])
    } finally { view.dispose(); control.dispose() }
  })
}
