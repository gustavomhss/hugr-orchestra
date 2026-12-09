import { For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import type { createWorkspaceModel } from "./model"
import type { AtlasReadMode, AtlasSourceReference } from "./types"
import type { AtlasScreen, AtlasScreenMap } from "./screen-data"
import { screenLabel } from "./screen-label"

export function AtlasScreenDetail(props: {
  screen: AtlasScreen
  map: AtlasScreenMap
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  onSelect: (id: string) => void
  onSelectScreen: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onOwnership: (id: string) => void
  onQuery: (id: string, mode?: AtlasReadMode) => void
}) {
  const language = useLanguage()
  const component = () => (props.screen.componentId ? props.workspace.nodes.get(props.screen.componentId) : undefined)
  const shared = () =>
    props.screen.componentId
      ? props.map.screens.filter(
          (screen) => screen.componentId === props.screen.componentId && screen.id !== props.screen.id,
        )
      : []
  const dependencies = () =>
    props.workspace.catalog.edges
      .filter((edge) => edge.relation === "depends-on" && edge.from === props.screen.componentId)
      .flatMap((edge) => props.workspace.nodes.get(edge.to) ?? [])
  const factCount = () =>
    props.workspace.knowledgeAvailable && props.screen.componentId
      ? (props.workspace.facts.get(props.screen.componentId)?.length ?? 0)
      : undefined
  const source = () => ({
    id: `sha256:${props.map.source.textDigest}`,
    label: props.map.source.path,
    path: props.map.source.path,
    kind: "code" as const,
  })
  return (
    <article class="ats-detail" data-screen-id={props.screen.id}>
      <header class="ats-detail-head">
        <span class="atv-eyebrow">{language.t("orchestra.atlas.screens.screen")}</span>
        <h2>{screenLabel(props.screen.key, language.t)}</h2>
        <code dir="ltr">{props.screen.key}</code>
        <p>{language.t("orchestra.atlas.screens.associationNote")}</p>
      </header>
      <section class="ats-binding">
        <div class="ats-binding-label">
          <Icon name="dock" />
          <span>{language.t("orchestra.atlas.screens.registeredScreen")}</span>
          <strong dir="ltr">{props.screen.key}</strong>
        </div>
        <div class="ats-binding-connector">
          <Icon name="down" />
          <span>{language.t("orchestra.atlas.screens.lazyImport")}</span>
        </div>
        <div class="ats-component">
          <Icon name="code" />
          <div>
            <span>{language.t("orchestra.atlas.screens.implementation")}</span>
            <code dir="ltr">{props.screen.componentId ?? props.screen.importPath}</code>
            <Show when={!props.screen.componentId}>
              <p>{language.t("orchestra.atlas.screens.unresolvedComponent")}</p>
            </Show>
          </div>
        </div>
      </section>
      <Show when={shared().length}>
        <section class="ats-shared">
          <h3>{language.t("orchestra.atlas.screens.sharedComponent")}</h3>
          <p>{language.t("orchestra.atlas.screens.sharedNote")}</p>
          <div>
            <For each={shared()}>
              {(screen) => (
                <button type="button" onClick={() => props.onSelectScreen(screen.id)}>
                  {screenLabel(screen.key, language.t)}
                  <code dir="ltr">{screen.key}</code>
                  <Icon name="arrow" />
                </button>
              )}
            </For>
          </div>
        </section>
      </Show>
      <section class="ats-evidence">
        <h3>{language.t("orchestra.atlas.screens.evidence")}</h3>
        <dl>
          <dt>{language.t("orchestra.atlas.screens.origin")}</dt>
          <dd>{language.t("orchestra.atlas.screens.extracted")}</dd>
          <dt>{language.t("orchestra.atlas.screens.sourceLine")}</dt>
          <dd>{props.screen.line}</dd>
          <dt>{language.t("orchestra.atlas.screens.sourceMode")}</dt>
          <dd>{language.t("orchestra.atlas.screens.workingTree")}</dd>
        </dl>
        <Btn
          label={language.t("orchestra.atlas.screens.openCurrentSource")}
          icon="code"
          onClick={() => props.onOpenSource(source())}
        />
        <details>
          <summary>
            {language.t("orchestra.atlas.screens.capturedSource")}
            <Icon name="chev" />
          </summary>
          <pre dir="ltr" tabindex="0" role="region" aria-label={language.t("orchestra.atlas.screens.capturedSource")}>{props.map.source.content}</pre>
        </details>
      </section>
      <section class="ats-investigate">
        <div class="atk-section-title">
          <h3>{language.t("orchestra.atlas.screens.investigate")}</h3>
          <Show when={factCount() !== undefined}>
            <span>{language.t("orchestra.atlas.screens.factCount", { count: factCount() ?? 0 })}</span>
          </Show>
        </div>
        <p>{language.t("orchestra.atlas.screens.catalogNote")}</p>
        <Show
          when={component()}
          fallback={<p class="atk-notice" role="status">{language.t("orchestra.atlas.screens.currentComponentMissing")}</p>}
        >
          {(node) => (
            <div class="atk-actions">
              <Btn
                primary
                icon="atlas"
                label={language.t("orchestra.atlas.screens.locate")}
                onClick={() => props.onSelect(node().id)}
              />
              <Btn
                icon="agents"
                label={language.t("orchestra.atlas.v2.ownership")}
                onClick={() => props.onOwnership(node().id)}
              />
              <Btn
                icon="fact"
                label={language.t("orchestra.atlas.workspace.facts")}
                onClick={() => props.onQuery(node().id, "facts")}
              />
              <Btn
                icon="relations"
                label={language.t("orchestra.atlas.screens.impact")}
                onClick={() => props.onQuery(node().id, "dependents")}
              />
              <Btn
                icon="search"
                label={language.t("orchestra.atlas.v2.queries")}
                onClick={() => props.onQuery(node().id)}
              />
            </div>
          )}
        </Show>
        <Show when={component()}>
          <div class="ats-dependencies">
            <h4>{language.t("orchestra.atlas.screens.dependencies")}</h4>
            <For
              each={dependencies().slice(0, 8)}
              fallback={<p class="atv-note" role="status">{language.t("orchestra.atlas.screens.noDependencies")}</p>}
            >
              {(node) => (
                <button type="button" onClick={() => props.onSelect(node.id)}>
                  <Icon name="code" />
                  <span>
                    <bdi>{node.title}</bdi>
                    <code dir="ltr" title={node.path}>{node.path}</code>
                  </span>
                  <Icon name="arrow" />
                </button>
              )}
            </For>
            <Show when={dependencies().length > 8}>
              <Btn
                label={language.t("orchestra.atlas.screens.allRelations")}
                onClick={() => props.onSelect(component()!.id)}
              />
            </Show>
          </div>
        </Show>
      </section>
    </article>
  )
}
