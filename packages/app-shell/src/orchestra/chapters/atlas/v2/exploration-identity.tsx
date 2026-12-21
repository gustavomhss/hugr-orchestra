import { createEffect, createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"

// The displayed identity is also the copied value. Short reading labels never replace it.
export function AtlasIdentityValue(props: { label: string; value: string; sourcePath?: boolean }) {
  const language = useLanguage()
  const [copy, setCopy] = createStore({ state: "idle" as "idle" | "pending" | "copied" | "error" })
  createEffect(() => {
    props.value
    setCopy("state", "idle")
  })
  const copyValue = async () => {
    const value = props.value
    setCopy("state", "pending")
    try {
      await navigator.clipboard.writeText(value)
      if (props.value === value) setCopy("state", "copied")
    } catch (error) {
      console.error("Atlas identity copy failed", error)
      if (props.value === value) setCopy("state", "error")
    }
  }
  return (
    <div class="atv-identity-value">
      <code class="atv-identity-code" data-source-path={props.sourcePath ? "" : undefined}>
        <For each={props.value.match(/[^/\\:]*[/\\:]|[^/\\:]+$/g) ?? [props.value]}>
          {(segment) => <><span class="atv-identity-segment">{segment}</span><wbr /></>}
        </For>
      </code>
      <button
        type="button"
        class="atv-identity-copy"
        aria-label={language.t("orchestra.atlas.v2.identity.copyNamed", { name: props.label })}
        disabled={copy.state === "pending"}
        onClick={() => void copyValue()}
      >
        {language.t("orchestra.atlas.v2.identity.copy")}
      </button>
      <Show when={copy.state === "copied"}>
        <span role="status">{language.t("orchestra.atlas.v2.identity.copied")}</span>
      </Show>
      <Show when={copy.state === "error"}>
        <span role="alert">{language.t("orchestra.atlas.v2.identity.copyError")}</span>
      </Show>
    </div>
  )
}

// This is only a reading aid. The full path remains the identity used by actions and copying.
export function AtlasPathSummary(props: { value: string }) {
  const language = useLanguage()
  const path = createMemo(() => {
    const segments = props.value.split(/[/\\]/).filter(Boolean)
    return { name: segments.at(-1) ?? props.value, parent: segments.at(-2) }
  })
  return (
    <span class="atv-path-summary" data-path-summary>
      <strong data-path-name dir="auto" title={path().name}>{path().name}</strong>
      <Show when={path().parent}>
        {(parent) => <span data-path-parent>{language.t("orchestra.atlas.v2.identity.parent", { parent: parent() })}</span>}
      </Show>
    </span>
  )
}
