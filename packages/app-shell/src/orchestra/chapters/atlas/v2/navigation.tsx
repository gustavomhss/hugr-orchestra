import { createEffect, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import type { AtlasModel } from "../atlas-model"
import { atlasExploreQuery, type AtlasRoute, type AtlasViewId } from "../atlas-route"
import { Icon } from "../kit/chips"
import { num } from "../kit/format"
import type { AtlasIconName } from "../kit/icons"
import { investigationHref } from "./state"
import "./workspace.css"

type CopyKey = Parameters<ReturnType<typeof useLanguage>["t"]>[0]
type Destination = { view: AtlasViewId; icon: AtlasIconName; label: CopyKey }

// Five places to understand the project. Screens, flows, changes, proposals and the
// library are perspectives inside Explore, not destinations of their own.
const PRIMARY: readonly Destination[] = [
  { view: "overview", icon: "overview", label: "orchestra.atlas.v2.nav.overview" },
  { view: "explore", icon: "graph", label: "orchestra.atlas.frame.nav.explore" },
  { view: "facts", icon: "checkc", label: "orchestra.atlas.v2.inspector.facts" },
  { view: "memory", icon: "memory", label: "orchestra.atlas.v2.nav.memory" },
  { view: "ownership", icon: "territory", label: "orchestra.atlas.v2.ownership" },
]

const TOOLS: readonly Destination[] = [
  { view: "review", icon: "inbox", label: "orchestra.atlas.v2.nav.review" },
  { view: "queries", icon: "search", label: "orchestra.atlas.v2.queries" },
  { view: "activity", icon: "history", label: "orchestra.atlas.v2.nav.activity" },
  { view: "genesis", icon: "settings", label: "orchestra.atlas.v2.nav.operations" },
]

export type AtlasNavigationProps = {
  route: AtlasRoute
  model?: AtlasModel
  onNavigate: (href: string) => void
  onToolsOpen: () => void
}

export function AtlasNavigation(props: AtlasNavigationProps) {
  const language = useLanguage()
  const sectionsId = createUniqueId()
  const [menu, setMenu] = createStore({ expanded: false })
  const elements: { toggle?: HTMLButtonElement } = {}
  const current = () => {
    if (["explore", "unit", "how", "architecture"].includes(props.route.view)) return "explore"
    return props.route.view === "fact" ? "facts" : props.route.view
  }
  const activeDestination = () =>
    [...PRIMARY, ...TOOLS].find((item) => item.view === current()) ?? PRIMARY[0]
  createEffect(() => {
    current()
    setMenu("expanded", false)
  })
  const pending = () => props.model?.curationCount() ?? 0
  // The investigation adapter preserves scope, selection, reading and preparation.
  // A selected object is never converted into a destination's scope or filter.
  const href = (view: AtlasViewId) =>
    investigationHref(props.route, view, view === "explore" ? atlasExploreQuery("map") : undefined)
  const toolsActive = () => TOOLS.some((item) => item.view === current())

  function navigate(event: MouseEvent, path: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    event.preventDefault()
    const target = event.currentTarget
    if (target instanceof HTMLElement) {
      const menu = target.closest("details")
      if (menu) {
        menu.open = false
        menu.querySelector("summary")?.focus()
      }
    }
    setMenu("expanded", false)
    if (elements.toggle?.getClientRects().length) elements.toggle.focus()
    props.onNavigate(path)
  }

  function destination(item: Destination) {
    return (
      <a
        class="atw-nav-link"
        href={href(item.view)}
        aria-current={current() === item.view ? "page" : undefined}
        data-atlas-destination={item.view}
        onClick={(event) => navigate(event, href(item.view))}
      >
        <Icon name={item.icon} />
        <span>{language.t(item.label)}</span>
        <Show when={item.view === "review" && pending() > 0}>
          <span
            class="atw-nav-count"
            aria-label={language.plural("orchestra.atlas.v2.nav.pending", pending(), { n: num(pending()) })}
          >
            {num(pending())}
          </span>
        </Show>
      </a>
    )
  }

  return (
    <nav
      class="atw-navigation"
      aria-label={language.t("orchestra.atlas.v2.nav.aria")}
      data-atlas-v2="navigation"
      data-expanded={menu.expanded || undefined}
      onFocusOut={(event) => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
        setMenu("expanded", false)
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menu.expanded) return
        event.preventDefault()
        event.stopPropagation()
        setMenu("expanded", false)
        elements.toggle?.focus()
      }}
    >
      <button
        type="button"
        class="atw-nav-toggle"
        data-atlas-nav-toggle
        ref={(element) => (elements.toggle = element)}
        aria-expanded={menu.expanded}
        aria-controls={sectionsId}
        aria-label={language.t("orchestra.atlas.v2.nav.switchSection", { section: language.t(activeDestination().label) })}
        onClick={() => setMenu("expanded", !menu.expanded)}
      >
        <Icon name={activeDestination().icon} />
        <span>{language.t(activeDestination().label)}</span>
        <Icon name="chev" />
      </button>
      <div class="atw-nav-sections" id={sectionsId}>
        <div class="atw-nav-primary" role="group" aria-label={language.t("orchestra.atlas.v2.nav.investigate")}>
          <For each={PRIMARY}>{destination}</For>
        </div>

        <div class="atw-nav-secondary">
          <details
            class="atw-nav-help"
            data-active={toolsActive() || undefined}
            onToggle={(event) => {
              if (event.currentTarget.open) props.onToolsOpen()
            }}
            onFocusOut={(event) => {
              if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
              event.currentTarget.open = false
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return
              event.preventDefault()
              event.stopPropagation()
              event.currentTarget.open = false
              event.currentTarget.querySelector("summary")?.focus()
            }}
          >
            <summary>
              {language.t("orchestra.atlas.v2.nav.operate")}
              <Icon name="chev" />
            </summary>
            <div class="atw-nav-help-content">
              <For each={TOOLS}>{destination}</For>
            </div>
          </details>
        </div>
      </div>
    </nav>
  )
}
