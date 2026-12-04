import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { openAtlasSheet } from "../sheets/state"
import { investigationHref, investigationState } from "./state"
import { knowledgeFacts, knowledgeState, type KnowledgeState } from "./knowledge-data"
import {
  KnowledgeEmpty,
  KnowledgeFactRow,
  KnowledgeHeader,
  KnowledgeStats,
  type AtlasKnowledgeViewProps,
} from "./knowledge-primitives"

const FILTERS = [
  ["all", "orchestra.atlas.knowledge.filter.all"],
  ["current", "orchestra.atlas.knowledge.state.current"],
  ["candidate", "orchestra.atlas.knowledge.state.candidate"],
  ["drifted", "orchestra.atlas.knowledge.state.drifted"],
  ["retired", "orchestra.atlas.knowledge.state.retired"],
  ["unknown", "orchestra.atlas.knowledge.state.unknown"],
] as const

export function AtlasKnowledgeLibrary(props: AtlasKnowledgeViewProps) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [page, setPage] = createStore({ count: 40 })
  const scope = () => investigationState(props.route).scope
  const state = (): KnowledgeState => FILTERS.find(([id]) => id === props.route.query.factState)?.[0] ?? "all"
  const scoped = createMemo(() => knowledgeFacts(props.model, { scope: scope() }))
  const rows = createMemo(() =>
    knowledgeFacts(props.model, {
      scope: scope(),
      text: props.route.query.factSearch,
      state: state(),
      tier: props.route.query.factTier,
    }),
  )
  const held = () => atlas.controller.state.review?.held ?? []
  const knowledge = () => props.model.R.readManifest?.knowledge
  const unavailable = () => !knowledge() || knowledge()?.projection.state !== "available"
  const projectionMissing = () => unavailable() && props.model.facts.length === 0
  const change = (patch: { factSearch?: string; factState?: string; factTier?: string }) => {
    setPage("count", 40)
    atlas.setQuery(patch, true)
  }
  return (
    <section class="atlas-v2 atk-page" data-atlas-v2="knowledge-library">
      <KnowledgeHeader
        eyebrow={scope() === "." ? props.model.R.project : scope()}
        title={language.t("orchestra.atlas.workspace.facts")}
        description={language.t("orchestra.atlas.knowledge.description")}
        icon="fact"
        actions={
          <>
            <Show when={scope() !== "."}>
              <Btn
                label={language.t("orchestra.atlas.workspace.repository")}
                onClick={() => {
                  setPage("count", 40)
                  atlas.setQuery({ scope: "." })
                }}
              />
            </Show>
            <Show when={props.model.writable()}>
              <Btn
                label={language.t("orchestra.atlas.knowledge.add")}
                icon="plus"
                onClick={() => openAtlasSheet({ kind: "add-fact", path: scope() === "." ? "" : scope() })}
              />
            </Show>
          </>
        }
      />
      <Show
        when={!projectionMissing()}
        fallback={
          <div class="atk-collection">
            <KnowledgeEmpty
              title={language.t("orchestra.atlas.knowledge.projectionMissing")}
              description={language.t("orchestra.atlas.knowledge.projectionMissingHint")}
              action={
                <Btn
                  label={language.t("orchestra.atlas.narrative.surface.knowledge")}
                  onClick={() =>
                    atlas.go(investigationHref(props.route, "explore", { surface: "knowledge", corpus: "genesis" }))
                  }
                />
              }
            />
          </div>
        }
      >
        <KnowledgeStats
          items={[
            { label: language.t("orchestra.atlas.knowledge.stat.total"), value: scoped().length },
            {
              label: language.t("orchestra.atlas.v2.fact.governing"),
              value: scoped().filter(
                (fact) => fact.kind === "fact" && !fact.retired && (fact.tier === "T0" || fact.tier === "T1"),
              ).length,
            },
            {
              label: language.t("orchestra.atlas.knowledge.stat.attention"),
              value: scoped().filter((fact) => ["candidate", "drifted"].includes(knowledgeState(fact))).length,
              tone: "attention",
            },
          ]}
        />
        <div class="atk-toolbar">
          <label class="atk-search">
            <Icon name="search" />
            <input
              type="search"
              value={props.route.query.factSearch ?? ""}
              placeholder={language.t("orchestra.atlas.knowledge.search")}
              aria-label={language.t("orchestra.atlas.knowledge.search")}
              onInput={(event) => change({ factSearch: event.currentTarget.value })}
            />
          </label>
          <label class="atk-select">
            <span>{language.t("orchestra.atlas.knowledge.authority")}</span>
            <select
              value={props.route.query.factTier ?? ""}
              onChange={(event) => change({ factTier: event.currentTarget.value })}
            >
              <option value="">{language.t("orchestra.atlas.knowledge.filter.all")}</option>
              <option value="T0">T0</option>
              <option value="T1">T1</option>
              <option value="T2">T2</option>
            </select>
          </label>
        </div>
        <div class="atk-filter-row" aria-label={language.t("orchestra.atlas.knowledge.filter.label")}>
          <For each={FILTERS}>
            {([id, label]) => (
              <button type="button" aria-pressed={state() === id} onClick={() => change({ factState: id })}>
                {language.t(label)}
                <span>
                  {id === "all" ? scoped().length : scoped().filter((fact) => knowledgeState(fact) === id).length}
                </span>
              </button>
            )}
          </For>
        </div>
        <Show when={unavailable()}>
          <p class="atk-notice">
            <Icon name="info" />
            {language.t("orchestra.atlas.knowledge.partial")}
          </p>
        </Show>
        <div class="atk-collection">
          <Show
            when={rows().length}
            fallback={
              <KnowledgeEmpty
                title={language.t("orchestra.atlas.knowledge.empty")}
                description={language.t("orchestra.atlas.knowledge.emptyHint")}
                action={
                  <Btn
                    label={language.t("orchestra.atlas.v2.filter.clear")}
                    onClick={() => change({ factSearch: "", factState: "all", factTier: "" })}
                  />
                }
              />
            }
          >
            <For each={rows().slice(0, page.count)}>
              {(fact) => (
                <KnowledgeFactRow
                  fact={fact}
                  held={held().includes(fact.key)}
                  selected={props.route.query.fact === fact.key}
                  onOpen={props.onOpenFact}
                />
              )}
            </For>
          </Show>
        </div>
        <footer class="atk-collection-foot">
          <span role="status">
            {language.t("orchestra.atlas.knowledge.showing", {
              shown: Math.min(page.count, rows().length),
              total: rows().length,
            })}
          </span>
          <Show when={rows().length > page.count}>
            <Btn label={language.t("orchestra.atlas.knowledge.more")} onClick={() => setPage("count", page.count + 40)} />
          </Show>
        </footer>
      </Show>
      <p class="atk-footnote">
        <Icon name="commit" />
        <span>
          {language.t("orchestra.atlas.knowledge.readAt", {
            revision: props.model.R.head || language.t("orchestra.atlas.workspace.unknown"),
          })}
        </span>
      </p>
    </section>
  )
}
