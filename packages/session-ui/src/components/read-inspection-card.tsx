import { createMemo, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useI18n } from "@orchestra/ui/context/i18n"
import { Button } from "@orchestra/ui/button"
import { ReadInspection } from "./read-inspection"
import { writeClipboard } from "./message-part/support"

export function ReadInspectionDisclosure(props: {
  value: unknown
  status?: string
  error?: string
  output?: string
  onSizeChange?: () => void
}) {
  const i18n = useI18n()
  const [state, setState] = createStore({ open: false })
  return (
    <details data-component="read-inspection-disclosure" onToggle={(event) => {
      setState("open", event.currentTarget.open)
      props.onSizeChange?.()
    }}>
      <summary>{i18n.t("ui.readInspection.title")}</summary>
      <Show when={state.open}><ReadInspectionCard {...props} /></Show>
    </details>
  )
}

export function ReadInspectionCard(props: { value: unknown; status?: string; error?: string; output?: string }) {
  const i18n = useI18n()
  const id = createUniqueId()
  const state = createMemo(() => ReadInspection.inspect(props.value, props.status, props.error))
  const receipt = createMemo(() => {
    const current = state()
    return current.kind === "receipt" ? current.receipt : undefined
  })
  const digest = createMemo(() => {
    const revision = receipt()?.revision
    return revision?.kind === "sha256" ? revision.digest : i18n.t("ui.readInspection.unverified")
  })
  const [copy, setCopy] = createStore({ ref: "", failed: false })
  const copyCall = async (ref: string) => {
    const succeeded = await writeClipboard("read(" + JSON.stringify({ ref }) + ")")
    setCopy({ ref, failed: !succeeded })
  }
  const coverage = (
    ranges: readonly { readonly start: number; readonly end: number }[],
    unit: string,
    empty: "ui.readInspection.none" | "ui.readInspection.noRendering" = "ui.readInspection.none",
  ) => (
    <>
      <span dir="ltr">{ranges.length
        ? i18n.t("ui.readInspection.rangeUnit", { unit, ranges: ReadInspection.ranges(ranges.slice(0, 20)) })
        : i18n.t(empty)}</span>
      <Show when={ranges.length > 20}>
        <details>
          <summary>{i18n.t("ui.readInspection.rangeRemainder", { count: ranges.length - 20 })}</summary>
          <span dir="ltr">{ReadInspection.ranges(ranges.slice(20))}</span>
        </details>
      </Show>
    </>
  )
  return (
    <section data-component="read-inspection" aria-labelledby={id} aria-busy={state().kind === "loading"}>
      <h4 id={id}>{i18n.t("ui.readInspection.title")}</h4>
      <Show when={receipt()} fallback={
        <p role="status">{i18n.t(
          state().kind === "loading" ? "ui.readInspection.loading" :
          state().kind === "expired" ? "ui.readInspection.expired" :
          state().kind === "baselineExpired" ? "ui.readInspection.baselineExpired" :
          state().kind === "conflict" ? "ui.readInspection.conflict" :
          state().kind === "failed" ? "ui.readInspection.failed" : "ui.readInspection.unavailable",
        )}</p>
      }>
        {(read) => (
          <>
            <dl>
              <dt>{i18n.t("ui.readInspection.source")}</dt>
              <dd><bdi>{read().source.resource}</bdi><details><summary><code dir="ltr">{read().source.kind}</code></summary><code dir="ltr">{read().source.canonical}</code></details></dd>
              <dt>{i18n.t("ui.readInspection.revision")}</dt>
              <dd><code dir="ltr">{digest()}</code></dd>
              <dt>{i18n.t("ui.readInspection.representation")}</dt>
              <dd><code dir="ltr">{read().representation}</code></dd>
              <dt>{i18n.t("ui.readInspection.requested")}</dt>
              <dd><code dir="ltr">{read().requested}</code></dd>
              <Show when={read().scope}>{(scope) => <>
                <dt>{i18n.t("ui.readInspection.scope")}</dt>
                <dd><code dir="ltr">{ReadInspection.ranges([scope()])}</code></dd>
              </>}</Show>
              <dt>{i18n.t("ui.readInspection.acquired")}</dt>
              <dd>{coverage(read().acquired.ranges, read().acquired.unit)}</dd>
              <dt>{i18n.t("ui.readInspection.delivered")}</dt>
              <dd>{coverage(read().delivered.ranges, read().delivered.unit)}</dd>
              <dt>{i18n.t("ui.readInspection.fragment")}</dt>
              <dd><code dir="ltr">{ReadInspection.ranges([read().fragment])}</code></dd>
              <Show when={read().rendering}>{(rendering) => <>
                <dt>{i18n.t("ui.readInspection.rendering")}</dt>
                <dd><code dir="ltr">{i18n.t("ui.readInspection.renderingExtent", {
                  ranges: ReadInspection.ranges([rendering()]), total: rendering().total,
                })}</code></dd>
              </>}</Show>
              <Show when={read().visibleRendering}>{(visible) => <>
                <dt>{i18n.t("ui.readInspection.visibleRendering")}</dt>
                <dd>{coverage(visible(), "utf16", "ui.readInspection.noRendering")}</dd>
              </>}</Show>
              <Show when={read().baseline}>{(base) => <>
                <dt>{i18n.t("ui.readInspection.baseline")}</dt>
                <dd><code dir="ltr">{base().id}</code><br /><code dir="ltr">{base().scope}</code></dd>
              </>}</Show>
              <Show when={read().changes}>{(changes) => <>
                <dt>{i18n.t("ui.readInspection.changes")}</dt>
                <dd>
                  <p>{i18n.t(changes().missing ? "ui.readInspection.missing" : changes().unchanged ? "ui.readInspection.unchanged" : "ui.readInspection.changed")}</p>
                  <code dir="ltr">{changes().baseline}</code>
                  <p><code dir="ltr">{changes().scope}</code></p>
                  <p dir="ltr"><code>{changes().before}</code> → <code>{changes().after}</code></p>
                  <p>{i18n.t("ui.readInspection.lengths", { before: changes().beforeLength, after: changes().afterLength })}</p>
                </dd>
              </>}</Show>
              <Show when={read().extraction}>{(extraction) => <>
                <dt>{i18n.t("ui.readInspection.extraction")}</dt><dd>{extraction()}</dd>
              </>}</Show>
              <Show when={read().anchors.length || read().omittedAnchors}>
                <dt>{i18n.t("ui.readInspection.anchors")}</dt>
                <dd><ul><For each={read().anchors}>{(anchor) =>
                  <li><code>{anchor.kind}</code> <bdi>{anchor.label}</bdi> <code dir="ltr">{ReadInspection.ranges([anchor])}</code></li>
                }</For></ul><Show when={read().omittedAnchors}><p>{i18n.t("ui.readInspection.anchorsOmitted", { count: read().omittedAnchors })}</p></Show></dd>
              </Show>
              <Show when={read().git}>{(git) => <>
                <dt>{i18n.t("ui.readInspection.git")}</dt>
                <dd><code dir="ltr">{git().revision}</code><br /><code dir="ltr">{git().kind} {git().object}</code><br /><bdi dir="ltr">{git().path}</bdi></dd>
              </>}</Show>
            </dl>
            <p role="status" data-slot="read-delivery-status" data-verified={read().delivered.verified} data-complete={read().delivered.complete}>
              {i18n.t(!read().delivered.verified ? "ui.readInspection.deliveryUnverified" : read().delivered.complete ? "ui.readInspection.pageComplete" : "ui.readInspection.pagePartial")}
              <Show when={read().more}> {i18n.t("ui.readInspection.more")}</Show>
            </p>
            <div data-slot="read-navigation">
              <For each={[
                { ref: read().next, label: "ui.readInspection.continue", copyLabel: "ui.readInspection.copyContinuation" },
                { ref: read().replay, label: "ui.readInspection.replay", copyLabel: "ui.readInspection.copyReplay" },
              ] as const}>
                {(action) => <Show when={action.ref} keyed>{(ref) => (
                  <div>
                    <span>{i18n.t(action.label)}</span>
                    <code dir="ltr">{"read(" + JSON.stringify({ ref }) + ")"}</code>
                    <Button type="button" size="small" onClick={() => void copyCall(ref)}
                      aria-label={i18n.t(action.copyLabel)}>
                      {i18n.t("ui.message.copy")}
                    </Button>
                    <Show when={copy.ref === ref && copy.failed}>
                      <p role="alert">{i18n.t("ui.readInspection.copyFailed")}</p>
                    </Show>
                    <span role="status">{copy.ref === ref && !copy.failed ? i18n.t("ui.message.copied") : ""}</span>
                  </div>
                )}</Show>}
              </For>
            </div>
            <p data-slot="read-context-note">{i18n.t("ui.readInspection.context")}</p>
          </>
        )}
      </Show>
      <Show when={(state().kind === "receipt" || state().kind === "unavailable") && props.output}>
        <details>
          <summary>{i18n.t("ui.readInspection.output")}</summary>
          <pre tabIndex={0} role="region" aria-label={i18n.t("ui.readInspection.output")}><code>{props.output}</code></pre>
        </details>
      </Show>
    </section>
  )
}
