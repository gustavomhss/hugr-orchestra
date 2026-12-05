import { createEffect, Show } from "solid-js"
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
      <code data-source-path={props.sourcePath ? "" : undefined}>{props.value}</code>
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
