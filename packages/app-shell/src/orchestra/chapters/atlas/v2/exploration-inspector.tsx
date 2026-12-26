import { createEffect, createMemo, createUniqueId, on, onCleanup, Show, untrack } from "solid-js"
import type { JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { PathText } from "../kit/text"
import { FactList, NodeKind, OwnerRead, SourceLink, SourceList } from "./read-context"
import { AtlasIdentityValue } from "./exploration-identity"
import type { ExplorerReaderState } from "./exploration"
import type { AtlasExplorerProps, AtlasObjectDetail } from "./types"

export function ExplorerObjectInspector(props: {
  detail: AtlasObjectDetail
  preparationTarget: string
  onClose: () => void
  registerHeading: (element: HTMLHeadingElement) => void
  explorer: AtlasExplorerProps
  relationships?: JSX.Element
  returnLabel?: string
  readingState?: ExplorerReaderState
  onReadingState?: (state: ExplorerReaderState, objectId: string, revision?: string, manifestId?: string) => void
}) {
  const language = useLanguage()
  const initialReading = untrack(() => props.readingState)
  const [view, setView] = createStore({
    tab: (initialReading?.tab ?? "summary") as ExplorerReaderState["tab"],
    restored: false,
  })
  const titleId = "atlas-inspector-" + createUniqueId()
  let contextHeading: HTMLHeadingElement | undefined
  let body: HTMLDivElement | undefined
  let readingId = props.detail.node.id
  let readingRevision = props.explorer.read.revision
  let readingManifest = props.explorer.read.manifestId
  let readingObserver: ResizeObserver | undefined
  let restoreSequence = 0
  let departing = false
  let scrollTop = 0
  const node = () => props.detail.node
  const selectedId = createMemo(() => node().id)
  // Explorer passes a fresh props object on navigation. Equal native identity
  // values must not rerun restoration after focus or target updates.
  const revision = createMemo(() => props.explorer.read.revision)
  const manifest = createMemo(() => props.explorer.read.manifestId)
  const codeSource = () => props.detail.sources.find((source) => source.kind === "code" && source.path === node().path)
  const summarySources = () => props.detail.sources.filter((source) =>
    source.id !== (node().purpose?.source.id ?? codeSource()?.id),
  )
  const saveReading = (captureScroll = false) => {
    if (!view.restored) return
    // A pointer or keyboard action can scroll its trigger immediately before
    // navigation, before the browser dispatches the corresponding scroll event.
    if (captureScroll && body?.getClientRects().length) scrollTop = body.scrollTop
    props.onReadingState?.({ tab: view.tab, scrollTop }, readingId, readingRevision, readingManifest)
  }
  const leave = (navigate: () => void) => {
    saveReading(true)
    departing = true
    navigate()
  }
  const close = () => leave(props.onClose)
  const openSource: AtlasExplorerProps["onOpenSource"] = (source) => leave(() => props.explorer.onOpenSource(source))
  const openFact: AtlasExplorerProps["onOpenFact"] = (key) => leave(() => props.explorer.onOpenFact(key))
  const openOwnership = () => leave(() => props.explorer.onOpenOwnership(node().id))
  const selectTab = (tab: ExplorerReaderState["tab"]) => {
    if (view.tab === tab) return
    setView("tab", tab)
    scrollTop = 0
    if (body) body.scrollTop = 0
    saveReading()
  }
  createEffect(on([selectedId, revision, manifest], ([id, revision, manifestId]) => {
    saveReading()
    readingObserver?.disconnect()
    const sequence = ++restoreSequence
    setView("restored", false)
    departing = false
    readingId = id
    readingRevision = revision
    readingManifest = manifestId
    const state = untrack(() => props.readingState)
    setView("tab", state?.tab ?? "summary")
    scrollTop = state?.scrollTop ?? 0
    const desiredScroll = scrollTop
    // The requested tab must exist and the reader must have its actual box
    // before assigning a scroll offset. A hidden or provisional body can clamp
    // that offset and publish the wrong position back to the cache.
    const observer = new ResizeObserver(() => {
      if (sequence !== restoreSequence || !body?.isConnected || !body.clientHeight || !body.clientWidth) return
      const explorer = body.closest<HTMLElement>('[data-atlas-v2="explorer"]')
      // A side panel changes Explorer width before its measured reading mode
      // updates. Wait for the same 928px split rule used by exploration-map;
      // restoring into the temporary full-width reader can clamp a long tab.
      if (explorer && explorer.dataset.readingLayout !== (explorer.clientWidth < 928 ? "exclusive" : "split")) return
      observer.disconnect()
      if (readingObserver === observer) readingObserver = undefined
      body.scrollTop = desiredScroll
      scrollTop = body.scrollTop
      setView("restored", true)
      saveReading()
    })
    readingObserver = observer
    if (body) {
      observer.observe(body)
      const explorer = body.closest<HTMLElement>('[data-atlas-v2="explorer"]')
      if (explorer) observer.observe(explorer)
    }
  }))
  // Child disposal can empty or hide this body before cleanup. Persist the
  // last live position; never sample teardown geometry and replace it with zero.
  onCleanup(() => {
    restoreSequence++
    readingObserver?.disconnect()
    saveReading()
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
        close()
      }}
    >
      <header class="atv-inspector-top">
        <Show when={props.returnLabel} fallback={<span>{language.t("orchestra.atlas.v2.inspector")}</span>}>
          {(label) => <button type="button" class="atv-inspector-return" onClick={close}>
            <Icon name="back" />
            <span>{label()}</span>
          </button>}
        </Show>
        <button
          type="button"
          class="atv-inline-icon"
          aria-label={language.t("orchestra.atlas.v2.inspector.close")}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      <div class="atv-inspector-body" data-reading-restored={view.restored ? "true" : "false"} ref={body} onScroll={(event) => {
        if (!view.restored || departing) return
        scrollTop = event.currentTarget.scrollTop
        saveReading()
      }}>
        <div class="atv-inspector-heading">
          <NodeKind node={node()} />
          <h2 id={titleId} tabindex="-1" ref={props.registerHeading}>
            {node().title}
          </h2>
          <code class="atv-inspector-path">
            <PathText text={node().path || node().id} />
          </code>
          <details class="atv-identity" data-object-identity>
            <summary>{language.t("orchestra.atlas.v2.reader.identity")}</summary>
            <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={node().path || node().id} />
            <Show when={node().path && node().path !== node().id}>
              <AtlasIdentityValue label={language.t("orchestra.atlas.v2.reader.objectId")} value={node().id} />
            </Show>
          </details>
          <Show when={node().external}>
            <span class="atv-note">{language.t("orchestra.atlas.v2.external")}</span>
          </Show>
        </div>
        <div class="atv-inspector-tabs" role="group" aria-label={language.t("orchestra.atlas.v2.inspector")}>
          <button type="button" aria-pressed={view.tab === "summary"} onClick={() => selectTab("summary")}>
            {language.t("orchestra.atlas.v2.inspector.summary")}
          </button>
          <button type="button" aria-pressed={view.tab === "facts"} onClick={() => selectTab("facts")}>
            {language.t("orchestra.atlas.exploration.factEntries")}
            <Show when={props.detail.facts}>
              <span>{props.detail.facts?.length}</span>
            </Show>
          </button>
          <button type="button" aria-pressed={view.tab === "sources"} onClick={() => selectTab("sources")}>
            {language.t("orchestra.atlas.v2.inspector.sources")}
          </button>
        </div>
        <Show when={view.tab === "summary"}>
          <section class="atv-inspector-section atv-inspector-purpose" data-reader-section="purpose">
            <h3>{language.t("orchestra.atlas.v2.purpose")}</h3>
            <Show
              when={node().purpose}
              fallback={<>
                <p class="atv-muted">{language.t("orchestra.atlas.v2.purpose.missing")}</p>
                <Show when={codeSource()}>
                  {(source) => <div class="atv-reader-reference">
                    <span class="atv-note">{language.t("orchestra.atlas.v2.reader.codeReference")}</span>
                    <SourceLink source={source()} onOpen={openSource} />
                  </div>}
                </Show>
              </>}
            >
              {(purpose) => <>
                <p class="atv-purpose-copy">{purpose().text}</p>
                <div class="atv-reader-reference">
                  <SourceLink source={purpose().source} onOpen={openSource} />
                </div>
              </>}
            </Show>
            <Show when={props.detail.canDrill}>
              <Btn label={language.t("orchestra.atlas.v2.enter")} icon="arrow" onClick={() => props.explorer.onDrill(node().id)} />
            </Show>
          </section>
          {props.relationships}
          <Show when={summarySources().length}>
            <section class="atv-inspector-section" data-reader-section="sources">
              <div class="atv-section-title">
                <h3>{language.t("orchestra.atlas.v2.sources")}</h3>
                <Show when={summarySources().length > 2}>
                  <button type="button" class="atv-text-action" onClick={() => selectTab("sources")}>
                    {language.t("orchestra.atlas.v2.reader.sourcesMore")}
                    <Icon name="arrow" />
                  </button>
                </Show>
              </div>
              <SourceList sources={summarySources().slice(0, 2)} onOpen={openSource} />
            </section>
          </Show>
          <section class="atv-inspector-section" data-reader-section="facts">
            <div class="atv-section-title">
              <h3>{language.t("orchestra.atlas.v2.inspector.facts")}</h3>
              <Show when={(props.detail.facts?.length ?? 0) > 2}>
                <button type="button" class="atv-text-action" onClick={() => selectTab("facts")}>
                  {language.t("orchestra.atlas.v2.facts.more")}
                  <Icon name="arrow" />
                </button>
              </Show>
            </div>
            <FactList facts={props.detail.facts?.slice(0, 2)} onOpen={openFact} />
          </section>
          <section class="atv-inspector-section" data-reader-section="ownership">
            <h3>{language.t("orchestra.atlas.v2.ownership")}</h3>
            <OwnerRead owners={props.detail.owners} policy={props.detail.policy} onOpenSource={openSource} />
            <Show when={props.detail.ownershipAvailable} fallback={<p class="atv-note">{language.t("orchestra.atlas.v2.ownership.unavailable")}</p>}>
              <Btn label={language.t("orchestra.atlas.v2.ownership.open")} icon="fact" onClick={openOwnership} />
            </Show>
          </section>
        </Show>
        <Show when={view.tab === "facts"}>
          <section class="atv-inspector-section" data-reader-section="facts">
            <h3>{language.t("orchestra.atlas.exploration.factEntries")}</h3>
            <p class="atv-note">{language.t("orchestra.atlas.exploration.factCountNote")}</p>
            <p class="atv-note">{language.t("orchestra.atlas.v2.facts.note")}</p>
            <FactList facts={props.detail.facts} onOpen={openFact} />
          </section>
        </Show>
        <Show when={view.tab === "sources"}>
          <section class="atv-inspector-section" data-reader-section="sources">
            <h3>{language.t("orchestra.atlas.v2.sources")}</h3>
            <SourceList sources={props.detail.sources} onOpen={openSource} />
          </section>
        </Show>
        <section class="atv-inspector-section atv-inspector-context" data-reader-section="context">
          <h3 class="atv-context-heading" tabindex="-1" ref={contextHeading}>{language.t("orchestra.atlas.v2.reader.context")}</h3>
          <div class="atv-selection-target" data-is-target={props.preparationTarget === node().id ? "true" : "false"}>
            <span role="status">{language.t(props.preparationTarget === node().id ? "orchestra.atlas.exploration.targetMatch" : "orchestra.atlas.exploration.targetDifferent")}</span>
            <Show when={props.explorer.onSetPreparationTarget && props.preparationTarget !== node().id}>
              <button type="button" class="atv-text-action" onClick={() => {
                props.explorer.onSetPreparationTarget?.(node().id)
                queueMicrotask(() => {
                  if (!contextHeading?.isConnected) return
                  contextHeading.focus({ preventScroll: true })
                  contextHeading.scrollIntoView({ block: "nearest", behavior: "instant" })
                })
              }}>
                <Icon name="pin" />
                {language.t("orchestra.atlas.v2.prepare.use")}
              </button>
            </Show>
          </div>
        </section>
        <footer class="atv-inspector-actions">
          <div>
            <Btn label={language.t("orchestra.atlas.v2.impact.short")} ariaLabel={language.t("orchestra.atlas.v2.impact")} icon="relations" disabled={!props.explorer.onInvestigateImpact} onClick={() => props.explorer.onInvestigateImpact?.(node().id)} />
            <Show when={!props.explorer.onInvestigateImpact}><p class="atv-note">{language.t("orchestra.atlas.v2.unavailable")}</p></Show>
          </div>
          <div>
            <Btn label={language.t("orchestra.atlas.v2.ask.short")} ariaLabel={language.t("orchestra.atlas.v2.ask")} icon="search" disabled={!props.explorer.onAsk} onClick={() => props.explorer.onAsk?.(node().id)} />
            <Show when={!props.explorer.onAsk}><p class="atv-note">{language.t("orchestra.atlas.v2.unavailable")}</p></Show>
          </div>
        </footer>
      </div>
    </aside>
  )
}
