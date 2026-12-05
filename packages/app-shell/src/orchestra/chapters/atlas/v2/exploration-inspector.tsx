import { createEffect, createMemo, createUniqueId, Show } from "solid-js"
import type { JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { FactList, NodeKind, OwnerRead, SourceLink, SourceList } from "./read-context"
import { AtlasIdentityValue } from "./exploration-identity"
import type { AtlasExplorerProps, AtlasObjectDetail } from "./types"

export function ExplorerObjectInspector(props: {
  detail: AtlasObjectDetail
  preparationTarget: string
  onClose: () => void
  registerHeading: (element: HTMLHeadingElement) => void
  explorer: AtlasExplorerProps
  relationships?: JSX.Element
}) {
  const language = useLanguage()
  const [view, setView] = createStore({ tab: "summary" as "summary" | "facts" | "sources" })
  const titleId = `atlas-inspector-${createUniqueId()}`
  let heading: HTMLHeadingElement | undefined
  const node = () => props.detail.node
  const selectedId = createMemo(() => node().id)
  const codeSource = () => props.detail.sources.find((source) => source.kind === "code" && source.path === node().path)
  createEffect(() => {
    selectedId()
    setView("tab", "summary")
  })
  return (
    <aside
      class="atv-inspector"
      data-atlas-v2="inspector"
      data-selected-id={node().id}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        props.onClose()
      }}
    >
      <header class="atv-inspector-top">
        <span>{language.t("orchestra.atlas.v2.inspector")}</span>
        <button
          type="button"
          class="atv-inline-icon"
          aria-label={language.t("orchestra.atlas.v2.inspector.close")}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div class="atv-inspector-heading">
        <NodeKind node={node()} />
        <h2 id={titleId} tabindex="-1" ref={(element) => { heading = element; props.registerHeading(element) }}>
          {node().title}
        </h2>
        <details class="atv-identity" data-object-identity>
          <summary>{language.t("orchestra.atlas.v2.identity.path")}</summary>
          <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={node().path || node().id} />
        </details>
        <div class="atv-selection-target" data-is-target={props.preparationTarget === node().id ? "true" : "false"}>
          <span role="status">{language.t(props.preparationTarget === node().id ? "orchestra.atlas.exploration.targetMatch" : "orchestra.atlas.exploration.targetDifferent")}</span>
          <Show when={props.explorer.onSetPreparationTarget && props.preparationTarget !== node().id}>
            <button type="button" class="atv-text-action" onClick={() => {
              props.explorer.onSetPreparationTarget?.(node().id)
              queueMicrotask(() => heading?.isConnected && heading.focus())
            }}>
              <Icon name="pin" />
              {language.t("orchestra.atlas.v2.prepare.use")}
            </button>
          </Show>
        </div>
        <Show when={node().external}>
          <span class="atv-note">{language.t("orchestra.atlas.v2.external")}</span>
        </Show>
        <Show when={props.detail.canDrill}>
          <Btn
            label={language.t("orchestra.atlas.v2.enter")}
            icon="arrow"
            onClick={() => props.explorer.onDrill(node().id)}
          />
        </Show>
      </div>
      <div class="atv-inspector-tabs" role="group" aria-label={language.t("orchestra.atlas.v2.inspector")}>
        <button type="button" aria-pressed={view.tab === "summary"} onClick={() => setView("tab", "summary")}>
          {language.t("orchestra.atlas.v2.inspector.summary")}
        </button>
        <button type="button" aria-pressed={view.tab === "facts"} onClick={() => setView("tab", "facts")}>
          {language.t("orchestra.atlas.exploration.factEntries")}
          <Show when={props.detail.facts}>
            <span>{props.detail.facts?.length}</span>
          </Show>
        </button>
        <button type="button" aria-pressed={view.tab === "sources"} onClick={() => setView("tab", "sources")}>
          {language.t("orchestra.atlas.v2.inspector.sources")}
        </button>
      </div>
      <div class="atv-inspector-body">
        <Show when={view.tab === "summary"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.purpose")}</h3>
            <Show
              when={node().purpose}
              fallback={<>
                <p class="atv-muted">{language.t("orchestra.atlas.v2.purpose.missing")}</p>
                <Show when={codeSource()}>
                  {(source) => <Btn
                    label={language.t("orchestra.atlas.v2.purpose.investigate")}
                    icon="code"
                    onClick={() => props.explorer.onOpenSource(source())}
                  />}
                </Show>
              </>}
            >
              {(purpose) => (
                <>
                  <p>{purpose().text}</p>
                  <SourceLink source={purpose().source} onOpen={props.explorer.onOpenSource} />
                </>
              )}
            </Show>
          </section>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.ownership")}</h3>
            <OwnerRead
              owners={props.detail.owners}
              policy={props.detail.policy}
              onOpenSource={props.explorer.onOpenSource}
            />
            <Btn
              label={language.t("orchestra.atlas.v2.ownership.open")}
              icon="fact"
              disabled={!props.detail.ownershipAvailable}
              tip={
                !props.detail.ownershipAvailable ? language.t("orchestra.atlas.v2.ownership.unavailable") : undefined
              }
              onClick={() => props.explorer.onOpenOwnership(node().id)}
            />
          </section>
          {props.relationships}
          <section class="atv-inspector-section">
            <div class="atv-section-title">
              <h3>{language.t("orchestra.atlas.v2.inspector.facts")}</h3>
              <Show when={(props.detail.facts?.length ?? 0) > 2}>
                <button type="button" class="atv-text-action" onClick={() => setView("tab", "facts")}>
                  {language.t("orchestra.atlas.v2.facts.more")}
                  <Icon name="arrow" />
                </button>
              </Show>
            </div>
            <FactList facts={props.detail.facts?.slice(0, 2)} onOpen={props.explorer.onOpenFact} />
          </section>
        </Show>
        <Show when={view.tab === "facts"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.exploration.factEntries")}</h3>
            <p class="atv-note">{language.t("orchestra.atlas.exploration.factCountNote")}</p>
            <p class="atv-note">{language.t("orchestra.atlas.v2.facts.note")}</p>
            <FactList facts={props.detail.facts} onOpen={props.explorer.onOpenFact} />
          </section>
        </Show>
        <Show when={view.tab === "sources"}>
          <section class="atv-inspector-section">
            <h3>{language.t("orchestra.atlas.v2.sources")}</h3>
            <SourceList sources={props.detail.sources} onOpen={props.explorer.onOpenSource} />
          </section>
        </Show>
      </div>
      <footer class="atv-inspector-actions">
        <Btn
          label={language.t("orchestra.atlas.v2.impact.short")}
          ariaLabel={language.t("orchestra.atlas.v2.impact")}
          icon="relations"
          disabled={!props.explorer.onInvestigateImpact}
          tip={!props.explorer.onInvestigateImpact ? language.t("orchestra.atlas.v2.unavailable") : undefined}
          onClick={() => props.explorer.onInvestigateImpact?.(node().id)}
        />
        <Btn
          label={language.t("orchestra.atlas.v2.ask.short")}
          ariaLabel={language.t("orchestra.atlas.v2.ask")}
          icon="search"
          disabled={!props.explorer.onAsk}
          onClick={() => props.explorer.onAsk?.(node().id)}
        />
      </footer>
    </aside>
  )
}
