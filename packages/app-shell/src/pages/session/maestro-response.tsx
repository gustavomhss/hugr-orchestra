import { Markdown } from "@orchestra/session-ui/markdown"
import { usePlatform } from "@/context/platform"

/** Render the retained result with the same sanitized Markdown as the conversation and Docs reader. */
export function MaestroResponse(props: { text: string; class?: string }) {
  const platform = usePlatform()
  const openLink = (event: MouseEvent) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null
    if (!anchor) return
    event.preventDefault()
    if (event.type === "auxclick" && event.button !== 1) return
    const url = anchor.getAttribute("href") ?? ""
    // Relative output links have no document base here. They cannot navigate the owning conversation.
    if (/^https?:\/\//i.test(url) && URL.canParse(url)) platform.openExternal(url)
  }
  return (
    <Markdown
      class={`maestro-response ${props.class ?? ""}`}
      text={props.text}
      onClick={openLink}
      onAuxClick={openLink}
    />
  )
}
