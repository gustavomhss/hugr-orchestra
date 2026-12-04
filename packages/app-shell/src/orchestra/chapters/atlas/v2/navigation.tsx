import { For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import type { AtlasModel } from "../atlas-model"
import type { AtlasRoute, AtlasViewId } from "../atlas-route"
import { Icon } from "../kit/chips"
import { num } from "../kit/format"
import type { AtlasIconName } from "../kit/icons"
import { investigationHref } from "./state"
import "./workspace.css"

type CopyKey = Parameters<ReturnType<typeof useLanguage>["t"]>[0]
const INVESTIGATIONS = ["screens", "flows", "changes", "proposals"] as const
type Investigation = (typeof INVESTIGATIONS)[number]
type DestinationId = AtlasViewId | "code-map" | Investigation
type Destination = { view: DestinationId; icon: AtlasIconName; label: CopyKey }

const PRIMARY: readonly Destination[] = [
  { view: "explore", icon: "fact", label: "orchestra.atlas.reading.nav" },
  { view: "memory", icon: "memory", label: "orchestra.atlas.v2.nav.memory" },
  { view: "facts", icon: "checkc", label: "orchestra.atlas.v2.inspector.facts" },
  { view: "ownership", icon: "territory", label: "orchestra.atlas.v2.ownership" },
  { view: "code-map", icon: "graph", label: "orchestra.atlas.narrative.surface.map" },
]

const TOOLS: readonly Destination[] = [
  { view: "screens", icon: "dock", label: "orchestra.atlas.narrative.surface.screens" },
  { view: "flows", icon: "workflow", label: "orchestra.atlas.narrative.surface.flows" },
  { view: "changes", icon: "drift", label: "orchestra.atlas.narrative.surface.changes" },
  { view: "proposals", icon: "stack", label: "orchestra.atlas.narrative.surface.proposals" },
  { view: "queries", icon: "search", label: "orchestra.atlas.v2.queries" },
  { view: "review", icon: "inbox", label: "orchestra.atlas.v2.nav.review" },
  { view: "activity", icon: "history", label: "orchestra.atlas.v2.nav.activity" },
]

export type AtlasNavigationProps = {
  route: AtlasRoute
  model?: AtlasModel
  onNavigate: (href: string) => void
}

export function AtlasNavigation(props: AtlasNavigationProps) {
  const language = useLanguage()
  const library = () =>
    props.route.view === "explore" &&
    (props.route.query.surface === "knowledge" || (!props.route.query.surface && props.route.query.corpus === "genesis"))
  const current = () => {
    if (props.route.view === "explore" && !library())
      return INVESTIGATIONS.find((surface) => surface === props.route.query.surface) ?? "code-map"
    if (props.route.view === "unit") return "code-map"
    return props.route.view === "fact" ? "facts" : props.route.view
  }
  const pending = () => props.model?.curationCount() ?? 0
  // The investigation adapter preserves scope, selection, reading and preparation.
  // A selected object is never converted into a destination's scope or filter.
  const href = (view: DestinationId) => {
    if (view === "code-map") return investigationHref(props.route, "explore", { surface: "map" })
    if (view === "screens" || view === "flows" || view === "changes" || view === "proposals")
      return investigationHref(props.route, "explore", { surface: view })
    if (view === "explore")
      return investigationHref(
        props.route,
        view,
        library() ? props.route.query : { surface: "knowledge", corpus: "genesis" },
      )
    return investigationHref(props.route, view)
  }
  const toolsActive = () =>
    TOOLS.some((item) => item.view === current()) || ["genesis", "how", "architecture"].includes(props.route.view)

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
    props.onNavigate(path)
  }

  function destination(item: Destination) {
    return (
      <a
        class="atw-nav-link"
        href={href(item.view)}
        aria-current={current() === item.view ? "page" : undefined}
        data-atlas-destination={item.view}
        data-atlas-perspective={item.view === "code-map" ? "map" : undefined}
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
    <nav class="atw-navigation" aria-label={language.t("orchestra.atlas.v2.nav.aria")} data-atlas-v2="navigation">
      <div class="atw-nav-primary" role="group" aria-label={language.t("orchestra.atlas.v2.nav.investigate")}>
        <For each={PRIMARY}>{destination}</For>
      </div>

      <div class="atw-nav-secondary">
        <details
          class="atw-nav-help"
          data-active={toolsActive() || undefined}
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
            {destination({ view: "overview", icon: "overview", label: "orchestra.atlas.v2.nav.home" })}
            {destination({ view: "genesis", icon: "settings", label: "orchestra.atlas.v2.nav.operations" })}
            <span>{language.t("orchestra.atlas.v2.nav.understand")}</span>
            {destination({ view: "how", icon: "fact", label: "orchestra.atlas.v2.nav.how" })}
            {destination({ view: "architecture", icon: "stack", label: "orchestra.atlas.v2.nav.architecture" })}
          </div>
        </details>
      </div>
    </nav>
  )
}
