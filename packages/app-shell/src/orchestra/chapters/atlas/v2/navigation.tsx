import { For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import type { AtlasModel } from "../atlas-model"
import type { AtlasRoute, AtlasViewId } from "../atlas-route"
import { Icon } from "../kit/chips"
import { useAtlas } from "../atlas-context"
import { num } from "../kit/format"
import type { AtlasIconName } from "../kit/icons"
import { investigationHref } from "./state"
import "./workspace.css"

type CopyKey = Parameters<ReturnType<typeof useLanguage>["t"]>[0]
type Destination = { view: AtlasViewId; icon: AtlasIconName; label: CopyKey }

const INVESTIGATE: readonly Destination[] = [
  { view: "explore", icon: "graph", label: "orchestra.atlas.v2.explore" },
  { view: "facts", icon: "fact", label: "orchestra.atlas.v2.inspector.facts" },
  { view: "ownership", icon: "territory", label: "orchestra.atlas.v2.ownership" },
  { view: "queries", icon: "search", label: "orchestra.atlas.v2.queries" },
]

const OPERATE: readonly Destination[] = [
  { view: "review", icon: "inbox", label: "orchestra.atlas.v2.nav.review" },
  { view: "memory", icon: "memory", label: "orchestra.atlas.v2.nav.memory" },
  { view: "activity", icon: "history", label: "orchestra.atlas.v2.nav.activity" },
]

export type AtlasNavigationProps = {
  route: AtlasRoute
  model?: AtlasModel
  onNavigate: (href: string) => void
}

export function AtlasNavigation(props: AtlasNavigationProps) {
  const language = useLanguage()
  const atlas = useAtlas()
  const current = () =>
    ["unit", "how", "architecture"].includes(props.route.view)
      ? "explore"
      : props.route.view === "fact"
        ? "facts"
        : props.route.view
  const pending = () => props.model?.curationCount() ?? 0
  const memory = () => {
    const seat = props.route.view === "memory" ? props.route.param.split("/")[0] : "backend"
    return ["backend", "jimmy", "archie", "maestro"].includes(seat) ? seat : "backend"
  }
  // The investigation adapter preserves scope, selection, reading and preparation.
  // A selected object is never converted into a destination's scope or filter.
  const href = (view: AtlasViewId) =>
    investigationHref(
      props.route,
      view,
      view === "explore" &&
      !props.route.query.surface &&
      !atlas.genesisKnowledge.loading &&
      atlas.genesisKnowledge()?.kind === "knowledge"
        ? { surface: "knowledge", corpus: "genesis" }
        : {},
      view === "memory" ? memory() : "",
    )
  const helpActive = () => props.route.view === "architecture" || props.route.view === "how"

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
    if (target instanceof HTMLElement) target.closest("details")?.removeAttribute("open")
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
    <nav class="atw-navigation" aria-label={language.t("orchestra.atlas.v2.nav.aria")} data-atlas-v2="navigation">
      <a
        class="atw-nav-brand"
        href={href("overview")}
        aria-label={language.t("orchestra.atlas.v2.nav.home")}
        aria-current={current() === "overview" ? "page" : undefined}
        onClick={(event) => navigate(event, href("overview"))}
      >
        <span>
          <Icon name="atlas" />
        </span>
        <strong>{language.t("orchestra.atlas.frame.rail.title")}</strong>
      </a>

      <div class="atw-nav-primary" role="group" aria-label={language.t("orchestra.atlas.v2.nav.investigate")}>
        <For each={INVESTIGATE}>{destination}</For>
      </div>

      <div class="atw-nav-operate" role="group" aria-label={language.t("orchestra.atlas.v2.nav.operate")}>
        <span class="atw-nav-group-label">{language.t("orchestra.atlas.v2.nav.operate")}</span>
        <For each={OPERATE}>{destination}</For>
      </div>

      <div class="atw-nav-secondary">
        <a
          class="atw-nav-operation"
          href={href("genesis")}
          aria-current={current() === "genesis" ? "page" : undefined}
          onClick={(event) => navigate(event, href("genesis"))}
        >
          <Icon name="settings" />
          <span>{language.t("orchestra.atlas.v2.nav.operations")}</span>
        </a>
        <details
          class="atw-nav-help"
          data-active={helpActive() || undefined}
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
          <summary
            aria-label={language.t("orchestra.atlas.v2.nav.help")}
            title={language.t("orchestra.atlas.v2.nav.help")}
          >
            <Icon name="info" />
          </summary>
          <div class="atw-nav-help-content">
            <span>{language.t("orchestra.atlas.v2.nav.understand")}</span>
            {destination({ view: "how", icon: "fact", label: "orchestra.atlas.v2.nav.how" })}
            {destination({ view: "architecture", icon: "stack", label: "orchestra.atlas.v2.nav.architecture" })}
          </div>
        </details>
      </div>
    </nav>
  )
}
