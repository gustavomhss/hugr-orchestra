import { createResource, createUniqueId, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import type { AtlasModel } from "../atlas-model"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { investigationHref, investigationState } from "./state"
import type { createWorkspaceModel } from "./model"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import "./home.css"
import { AtlasBoard } from "./board"

const DESTINATIONS = [
  { id: "understand", icon: "graph", view: "explore", query: { surface: "map" } },
  { id: "responsibility", icon: "territory", view: "ownership", query: {} },
  { id: "investigate", icon: "search", view: "queries", query: {} },
  { id: "change", icon: "branch", view: "explore", query: { surface: "changes" } },
] as const

export function AtlasHomeWorkspace(props: {
  onSelect: (id: string) => void
  active: boolean
  model: AtlasModel
  route: AtlasRoute
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const searchHintId = createUniqueId()
  const [form, setForm] = createStore({ search: "" })
  const [saved, { refetch }] = createResource(
    () => props.active,
    async () => {
      try {
        return await props.api.list()
      } catch (error) {
        console.error("Atlas recent investigations unavailable", error)
        throw error
      }
    },
  )
  const recent = () => {
    if (saved.error) return []
    const value = saved()
    return value?.state === "ok"
      ? value.entries
          .filter((entry) => entry.kind === "investigation")
          .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 4)
      : []
  }
  const canSearchKnowledge = () => !atlas.genesisKnowledge.loading && atlas.genesisKnowledge()?.kind === "knowledge"
  const openAttention = (factState?: "drifted" | "candidate") => {
    // The Overview totals cover the whole project, even after a scoped investigation.
    atlas.go(investigationHref(props.route, factState ? "facts" : "review", {
      scope: ".",
      target: investigationState(props.route).preparationTarget,
      factState,
    }))
  }
  const search = () => {
    const text = form.search.trim()
    if (!text) return
    const destination = canSearchKnowledge()
      ? { surface: "knowledge", corpus: "genesis", q: text }
      : { surface: "map", mapFilter: text }
    atlas.go(investigationHref(props.route, "explore", { ...destination, scope: ".", object: undefined }))
  }
  return (
    <section class="atlas-v2 athome-page" data-atlas-v2="home-workspace" hidden={!props.active}>
      <header class="athome-hero athome-board-head">
        <h1>{language.t("orchestra.atlas.v2.nav.overview")}</h1>
        <form
          class="athome-search"
          onSubmit={(event) => {
            event.preventDefault()
            search()
          }}
        >
          <Icon name="search" />
          <input
            dir="auto"
            aria-label={language.t(canSearchKnowledge() ? "orchestra.atlas.home.searchLibrary" : "orchestra.atlas.home.search")}
            aria-describedby={searchHintId}
            placeholder={language.t(
              canSearchKnowledge()
                ? "orchestra.atlas.genesis.knowledge.search"
                : "orchestra.atlas.v2.board.search",
            )}
            value={form.search}
            onInput={(event) => setForm("search", event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === "Escape") setForm("search", "") }}
          />
          <button
            type="submit"
            disabled={!form.search.trim()}
            aria-label={language.t(canSearchKnowledge() ? "orchestra.atlas.home.searchLibrary" : "orchestra.atlas.home.search")}
          >
            <Icon name="arrow" />
          </button>
        </form>
        <p id={searchHintId} class="athome-search-hint">
          {language.t(canSearchKnowledge() ? "orchestra.atlas.home.libraryHint" : "orchestra.atlas.home.codeHint")}
        </p>
      </header>
      <Show when={props.active}>
        <AtlasBoard workspace={props.workspace} model={props.model} onSelect={props.onSelect}
          query={form.search} clearSearch={() => setForm("search", "")} />
      </Show>
      <div class="athome-hero">
        <div class="athome-start-actions">
          <Btn
            label={language.t("orchestra.atlas.home.ask")}
            icon="search"
            onClick={() => atlas.go(investigationHref(props.route, "queries", {
              collection: undefined,
              saved: undefined,
              execution: undefined,
              assistant: "1",
            }))}
          />
          <Btn
            label={language.t("orchestra.atlas.home.fromScreen")}
            icon="dock"
            onClick={() => atlas.go(investigationHref(props.route, "explore", { surface: "screens" }))}
          />
        </div>
      </div>
      <Show
        when={props.model.curationCount() + props.model.stats().drifted + props.model.stats().candidates > 0}
      >
        <section class="athome-attention" aria-label={language.t("orchestra.atlas.home.attention")}>
        <button
          type="button"
          class="athome-attention-item"
          onClick={() => openAttention()}
        >
          <Icon name="inbox" />
          <strong>{language.plural("orchestra.atlas.home.reviewCount", props.model.curationCount(), { count: props.model.curationCount() })}</strong>
          <Icon name="arrow" />
        </button>
        <button
          type="button"
          class="athome-attention-item"
          onClick={() => openAttention("drifted")}
        >
          <Icon name="drift" />
          <strong>{language.plural("orchestra.atlas.home.driftedCount", props.model.stats().drifted, { count: props.model.stats().drifted })}</strong>
          <Icon name="arrow" />
        </button>
        <button
          type="button"
          class="athome-attention-item"
          onClick={() => openAttention("candidate")}
        >
          <Icon name="fact" />
          <strong>
            {language.plural("orchestra.atlas.home.candidatesCount", props.model.stats().candidates, { count: props.model.stats().candidates })}
          </strong>
          <Icon name="arrow" />
        </button>
        </section>
      </Show>
      <div class="athome-main">
        <section class="athome-intents">
          <h2>{language.t("orchestra.atlas.home.choose")}</h2>
          <For each={DESTINATIONS}>
            {(destination) => (
              <button
                type="button"
                class="athome-intent"
                onClick={() => atlas.go(investigationHref(props.route, destination.view, destination.query))}
              >
                <span class="athome-intent-icon">
                  <Icon name={destination.icon} />
                </span>
                <span>
                  <strong>{language.t(`orchestra.atlas.home.${destination.id}.title`)}</strong>
                  <small>{language.t(`orchestra.atlas.home.${destination.id}.description`)}</small>
                </span>
                <Icon name="arrow" />
              </button>
            )}
          </For>
        </section>
        <aside class="athome-aside">
          <section class="athome-read">
            <span class="atw-eyebrow">{language.t("orchestra.atlas.home.reading")}</span>
            <div>
              <span class="atv-status-dot" data-coverage={props.workspace.catalog.coverage.classification} />
              <strong>
                {language.t(`orchestra.atlas.v2.coverage.${props.workspace.catalog.coverage.classification}`)}
              </strong>
            </div>
            <p>{language.t("orchestra.atlas.home.coverageNote")}</p>
            <dl>
              <dt>{language.t("orchestra.atlas.home.files")}</dt>
              <dd>{props.workspace.catalog.coverage.extraction.trackedFiles}</dd>
              <dt>{language.t("orchestra.atlas.home.facts")}</dt>
              <dd>
                {props.workspace.knowledgeAvailable
                  ? props.model.facts.length
                  : language.t("orchestra.atlas.workspace.unknown")}
              </dd>
            </dl>
          </section>
        </aside>
      </div>
      <section class="athome-recent">
        <div class="atn-section-heading">
          <h2>{language.t("orchestra.atlas.home.recent")}</h2>
          <Btn
            label={language.t("orchestra.atlas.home.allSaved")}
            icon="arrow"
            onClick={() => atlas.go(investigationHref(props.route, "queries", { collection: "saved" }))}
          />
        </div>
        <Show when={saved.error}>
          <p class="atn-muted athome-recent-error" role="alert">
            {language.t("orchestra.atlas.home.recentError")}{" "}
            <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
          </p>
        </Show>
        <Show when={saved.loading}>
          <p class="atn-muted" role="status">
            {language.t("orchestra.atlas.v2.read.loading")}
          </p>
        </Show>
        <div class="athome-recent-list">
          <For
            each={recent()}
            fallback={
              <Show when={!saved.loading && !saved.error}>
                <p class="atn-muted" role="status">{language.t("orchestra.atlas.home.noRecent")}</p>
              </Show>
            }
          >
            {(entry) => (
              <button
                type="button"
                onClick={() => atlas.go(investigationHref(props.route, "queries", { saved: entry.artifactId }))}
              >
                <Icon name="search" />
                <strong dir="auto" title={entry.title}>{entry.title}</strong>
                <code dir="ltr" title={entry.artifactId}>{entry.artifactId.slice(0, 10)}</code>
                <Icon name="arrow" />
              </button>
            )}
          </For>
        </div>
      </section>
    </section>
  )
}
