import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Option } from "effect"
import { createEffect, createSignal, For, Show, onCleanup } from "solid-js"
import type { useLanguage } from "@/context/language"
import type { Platform } from "@/context/platform"

export function ActivityAttestationView(props: { language: ReturnType<typeof useLanguage>; platform: Platform; scope: () => string | undefined }) {
  const language = props.language
  const platform = props.platform
  const scope = props.scope
  const [pairs, setPairs] = createSignal<ActivityAttestation.CheckoutPairs>()
  const [pairID, setPairID] = createSignal("")
  const [commits, setCommits] = createSignal("")
  const [binding, setBinding] = createSignal<ActivityAttestation.CheckoutBinding>()
  const [busy, setBusy] = createSignal(false)
  const [status, setStatus] = createSignal<"failed" | "recorded">()
  let sequence = 0
  onCleanup(() => { sequence++ })
  createEffect(() => {
    scope()
    sequence++
    setPairs(undefined)
    setPairID("")
    setCommits("")
    setBinding(undefined)
    setBusy(false)
    setStatus(undefined)
  })
  function changed() {
    sequence++
    setBinding(undefined)
    setStatus(undefined)
    setBusy(false)
  }
  async function list() {
    const url = scope()
    if (!url || !platform.discoverActivityAttestation) return
    const id = ++sequence
    setBusy(true)
    setBinding(undefined)
    setStatus(undefined)
    const result = await platform.discoverActivityAttestation(url).catch(() => undefined)
    if (id !== sequence || scope() !== url) return
    setBusy(false)
    if (!result || !("pairs" in result)) { setPairs(undefined); setStatus("failed"); return }
    setPairs(result)
    setPairID("")
  }
  async function bind() {
    const url = scope()
    const claim = ActivityAttestation.decodeCheckoutClaim({ pairID: pairID(), commitSHAs: commits().trim().split(/[\s,]+/) })
    if (!url || !platform.discoverActivityAttestation || Option.isNone(claim)) { setStatus("failed"); return }
    const id = ++sequence
    setBusy(true)
    setBinding(undefined)
    setStatus(undefined)
    const result = await platform.discoverActivityAttestation(url, claim.value).catch(() => undefined)
    if (id !== sequence || scope() !== url) return
    setBusy(false)
    if (!result || !("targetID" in result)) { setStatus("failed"); return }
    setBinding(result)
  }
  async function confirm() {
    const url = scope()
    const request = binding()
    if (!url || !request || !platform.attestActivityCheckout) return
    const id = ++sequence
    setBusy(true)
    setStatus(undefined)
    const receipt = await platform.attestActivityCheckout(url, request).catch(() => undefined)
    if (id !== sequence || scope() !== url) return
    setBusy(false)
    setBinding(undefined)
    setStatus(receipt ? "recorded" : "failed")
  }
  return (
    <Show when={scope() && platform.discoverActivityAttestation && platform.attestActivityCheckout}>
      <section aria-label={language.t("orchestra.monitor.attestTitle")}>
        <h3>{language.t("orchestra.monitor.attestTitle")}</h3>
        <p class="mx-note">{language.t("orchestra.monitor.attestHelp")}</p>
        <button type="button" class="mx-btn" disabled={busy()} onClick={() => void list()}>{language.t("orchestra.monitor.attestList")}</button>
        <Show when={pairs()}>{(snapshot) => <>
          <Show when={snapshot().partial}><p role="status">{language.t("orchestra.monitor.attestPartial")}</p></Show>
          <label>{language.t("orchestra.monitor.attestPair")}
            <select value={pairID()} disabled={busy()} onChange={(event) => { setPairID(event.currentTarget.value); changed() }}>
              <option value="">{language.t("orchestra.monitor.attestChoose")}</option>
              <For each={snapshot().pairs}>{(pair) => <option value={pair.pairID}>{pair.primary} · {pair.second}</option>}</For>
            </select>
          </label>
          <label>{language.t("orchestra.monitor.attestCommits")}
            <textarea value={commits()} disabled={busy()} onInput={(event) => { setCommits(event.currentTarget.value); changed() }} />
          </label>
          <button type="button" class="mx-btn" disabled={busy() || !pairID()} onClick={() => void bind()}>{language.t("orchestra.monitor.attestCheck")}</button>
        </>}</Show>
        <Show when={binding()}>{(request) => <>
          <p><code>{request().phrase}</code></p>
          <button type="button" class="mx-btn" disabled={busy()} onClick={() => void confirm()}>{language.t("orchestra.monitor.attestConfirm")}</button>
        </>}</Show>
        <Show when={status()}>{(value) => <p role="status">{language.t(value() === "recorded" ? "orchestra.monitor.attestRecorded" : "orchestra.monitor.attestFailed")}</p>}</Show>
      </section>
    </Show>
  )
}
