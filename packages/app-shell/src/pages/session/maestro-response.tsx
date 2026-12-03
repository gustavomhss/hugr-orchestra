import { Markdown } from "@orchestra/session-ui/markdown"
import { onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { markUnavailableMaestroReferences } from "./maestro-references"

/** Render the retained result with the same sanitized Markdown as the conversation and Docs reader. */
export function MaestroResponse(props: { text: string; class?: string }) {
  const platform = usePlatform()
  const language = useLanguage()
  const [state, setState] = createStore({ unavailable: false })
  let root!: HTMLDivElement
  onMount(() => {
    const update = () => setState("unavailable", markUnavailableMaestroReferences(root))
    update()
    // Markdown renders asynchronously and can replace retained blocks after their text changes.
    const observer = new MutationObserver(update)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] })
    onCleanup(() => observer.disconnect())
  })
  const openLink = (event: MouseEvent) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null
    if (!anchor) return
    event.preventDefault()
    if (event.type === "auxclick" && event.button !== 1) return
    const url = (anchor.getAttribute("href") ?? "").trim()
    if (/^https?:\/\//i.test(url) && URL.canParse(url)) platform.openExternal(url)
  }
  return (
    <div ref={root}>
      <Markdown
        class={`maestro-response ${props.class ?? ""}`}
        text={props.text}
        onClick={openLink}
        onAuxClick={openLink}
      />
      <Show when={state.unavailable}>
        <p class="orchestra-governance-note" data-slot="maestro-unavailable-references">
          {language.t("orchestra.governance.references.unavailable")}
        </p>
      </Show>
    </div>
  )
}
