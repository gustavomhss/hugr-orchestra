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
  RecordedContentNote,
  type AtlasKnowledgeViewProps,
} from "./knowledge-primitives"
import { AtlasIdentityValue } from "./exploration-identity"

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
  const controls: { search?: HTMLInputElement } = {}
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
  const filtered = () => !!props.route.query.factSearch?.trim() || state() !== "all" || !!props.route.query.factTier
  const stateLabel = () => language.t(FILTERS.find(([id]) => id === state())![1])
  const authorityLabel = () => language.t(
    props.route.query.factTier === "T0" ? "orchestra.atlas.workspace.factAuthorityCore"
      : props.route.query.factTier === "T1" ? "orchestra.atlas.workspace.factAuthorityRule"
        : props.route.query.factTier === "T2" ? "orchestra.atlas.workspace.factAuthoritySuggestion"
          : "orchestra.atlas.knowledge.filter.all",
  )
  const knowledge = () => props.model.R.readManifest?.knowledge
  const unavailable = () => !knowledge() || knowledge()?.projection.state !== "available"
  const projectionMissing = () => unavailable() && props.model.facts.length === 0
  const change = (patch: { factSearch?: string; factState?: string; factTier?: string }) => {
    setPage("count", 40)
    atlas.setQuery(patch, true)
  }
  const clearFilters = () => {
    change({ factSearch: "", factState: "all", factTier: "" })
    queueMicrotask(() => controls.search?.focus())
  }
  return (
    <section class="atlas-v2 atk-page atk-library" data-atlas-v2="knowledge-library">
      <KnowledgeHeader
        eyebrow={scope() === "." ? undefined : scope().split("/").at(-1)}
        title={language.t("orchestra.atlas.workspace.facts")}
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
        <details class="atk-library-about">
          <summary>{language.t("orchestra.atlas.v2.facts.about")}</summary>
          <p>{language.t("orchestra.atlas.knowledge.description")}</p>
          <p>{language.t("orchestra.atlas.v2.fact.authorityHelp")}</p>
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
        </details>
        <div class="atk-toolbar">
          <label class="atk-search">
            <Icon name="search" />
            <input
              type="search"
              dir="auto"
              ref={(element) => (controls.search = element)}
              value={props.route.query.factSearch ?? ""}
              placeholder={language.t("orchestra.atlas.knowledge.search")}
              aria-label={language.t("orchestra.atlas.knowledge.search")}
              onInput={(event) => change({ factSearch: event.currentTarget.value })}
            />
          </label>
          <Show when={filtered() && rows().length > 0}>
            <Btn label={language.t("orchestra.atlas.v2.filter.clear")} onClick={clearFilters} />
          </Show>
        </div>
        <details class="atk-library-filters" data-atlas-fact-filters>
          <summary>
            <span>{language.t("orchestra.atlas.knowledge.filter.label")}</span>
            <span>{language.t("orchestra.atlas.v2.facts.filterValues", { state: stateLabel(), authority: authorityLabel() })}</span>
          </summary>
          <div class="atk-library-filter-fields">
            <label class="atk-select">
              <span>{language.t("orchestra.atlas.v2.facts.stateFilter")}</span>
              <select value={state()} onChange={(event) => change({ factState: event.currentTarget.value })}>
                <For each={FILTERS}>
                  {([id, label]) => <option value={id}>{language.t(label)}</option>}
                </For>
              </select>
            </label>
            <label class="atk-select">
              <span>{language.t("orchestra.atlas.knowledge.authority")}</span>
              <select value={props.route.query.factTier ?? ""} onChange={(event) => change({ factTier: event.currentTarget.value })}>
                <option value="">{language.t("orchestra.atlas.knowledge.filter.all")}</option>
                <option value="T0">{language.t("orchestra.atlas.workspace.factAuthorityCore")}</option>
                <option value="T1">{language.t("orchestra.atlas.workspace.factAuthorityRule")}</option>
                <option value="T2">{language.t("orchestra.atlas.workspace.factAuthoritySuggestion")}</option>
              </select>
            </label>
          </div>
        </details>
        <Show when={unavailable()}>
          <p class="atk-notice" role="status">
            <Icon name="info" />
            {language.t("orchestra.atlas.knowledge.partial")}
          </p>
        </Show>
        <RecordedContentNote />
        <div class="atk-collection" data-fact-results>
          <Show
            when={rows().length}
            fallback={
              <KnowledgeEmpty
                title={language.t(filtered() ? "orchestra.atlas.v2.facts.filteredEmpty" : "orchestra.atlas.v2.facts.empty")}
                description={filtered() ? language.t("orchestra.atlas.v2.facts.filteredEmptyHint") : undefined}
                action={
                  <Show when={filtered()}>
                    <Btn label={language.t("orchestra.atlas.v2.filter.clear")} onClick={clearFilters} />
                  </Show>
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
      <details class="atv-identity atk-library-identity">
        <summary>{language.t("orchestra.atlas.v2.read.identity")}</summary>
        <dl>
          <dt>{language.t("orchestra.atlas.v2.scope")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.scope")} value={scope()} /></dd>
          <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.read.revision")} value={props.model.R.head || language.t("orchestra.atlas.workspace.unknown")} /></dd>
        </dl>
      </details>
    </section>
  )
}
