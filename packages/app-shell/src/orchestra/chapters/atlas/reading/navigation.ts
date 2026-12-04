import { createEffect, on } from "solid-js"
import { useAtlas, type AtlasContextValue } from "../atlas-context"
import { atlasHref, type AtlasQueryPatch } from "../atlas-route"

export const topicLabels = {
  "orchestra.s1": "orchestra.atlas.genesis.knowledge.scope.s1",
  "orchestra.interfaces": "orchestra.atlas.genesis.knowledge.scope.s2",
  "orchestra.s3.agents": "orchestra.atlas.genesis.knowledge.scope.s3",
  "atlas-continuity-rag-genesis": "orchestra.atlas.genesis.knowledge.scope.s4",
  "s5-isolated-20261129": "orchestra.atlas.genesis.knowledge.scope.s5",
} as const

const positions = new WeakMap<AtlasContextValue, Map<string, string>>()

export function useReadingNavigation() {
  const atlas = useAtlas()
  const query = () => atlas.route().query
  const clear = { gdoc: "", gsource: "", gitem: "", gexcerpt: "", gsection: "", gfrom: "", gtrail: "" }
  // Keep existing deep links, historical manifests and investigation scope intact on every reading step.
  const href = (patch: AtlasQueryPatch) =>
    atlasHref("explore", "", { ...query(), surface: "knowledge", corpus: "genesis", ...patch })
  const results = () => href(clear)

  function bindFocus(root: HTMLElement) {
    const remembered = positions.get(atlas) ?? new Map<string, string>()
    positions.set(atlas, remembered)
    const current = () => atlasHref(atlas.route().view, atlas.route().param, query())
    root.addEventListener(
      "click",
      (event) => {
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a.atr-forward")
        const next = link && link.getAttribute("href")
        if (!next) return
        // Overview and Explore can host the same results, including in a workspace without a catalog.
        remembered.set(current(), next)
        if (!query().gdoc) remembered.set(results(), next)
        if (remembered.size > 64) remembered.delete(remembered.keys().next().value!)
      },
      { capture: true },
    )
    createEffect(
      on(
        () =>
          [atlas.route().view, query().gdoc, query().gsource, query().gitem, query().gsection, query().gexcerpt].join(
            "/",
          ),
        () => {
          const key = current()
          queueMicrotask(() => {
            if (!root.isConnected || !root.getClientRects().length || key !== current()) return
            const next = remembered.get(key)
            const anchor =
              next &&
              [...root.querySelectorAll<HTMLAnchorElement>("a.atr-forward")].find(
                (link) => link.getAttribute("href") === next,
              )
            const target = anchor || (query().gdoc && root.querySelector<HTMLElement>("h1"))
            if (!target) return
            if (anchor) remembered.delete(key)
            target.focus({ preventScroll: true })
            const start = anchor || root.querySelector<HTMLElement>(".atr-back") || target
            start.scrollIntoView({ block: anchor ? "nearest" : "start", behavior: "instant" })
          })
        },
      ),
    )
  }
  return { query, href, results, clear, bindFocus }
}

export type ReadingNavigation = ReturnType<typeof useReadingNavigation>
