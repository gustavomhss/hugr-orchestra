import { createMemo, For, Match, Show, Switch } from "solid-js"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn, Seven } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtlasLink } from "../kit/text"
import { indexGenesis, type IndexedGenesis } from "../views/genesis-index"
import { AtlasDocumentReader } from "./reader"
import { topicLabels, useReadingNavigation, type ReadingNavigation } from "./navigation"
import { investigationHref } from "../v2/state"
import "./reading.css"

const libraryIndexes = new WeakMap<Parameters<typeof indexGenesis>[0], IndexedGenesis>()
const emptyIndex = indexGenesis([])

export function AtlasReadingLibrary() {
  const atlas = useAtlas()
  const language = useLanguage()
  const nav = useReadingNavigation()
  const result = () =>
    atlas.genesisKnowledge.loading || atlas.genesisKnowledge.error ? undefined : atlas.genesisKnowledge()
  const unavailable = () => {
    const value = result()
    return value?.kind === "unavailable" ? value : undefined
  }
  const active = () => {
    const value = result()
    return value?.kind === "knowledge" ? value : undefined
  }
  const index = createMemo(() => {
    const documents = active()?.documents
    if (!documents) return emptyIndex
    const previous = libraryIndexes.get(documents)
    if (previous) return previous
    const current = indexGenesis(documents)
    libraryIndexes.set(documents, current)
    return current
  })
  return (
    <section class="atr-library" data-atlas-reading="library" aria-busy={atlas.genesisKnowledge.loading}>
      <Show
        when={active()}
        keyed
        fallback={
          <div class="atr-status">
            <h1>{language.t("orchestra.atlas.reading.title")}</h1>
            <Switch
              fallback={
                <>
                  <p role="alert">{language.t("orchestra.atlas.genesis.knowledge.unavailable")}</p>
                  <Btn label={language.t("orchestra.atlas.v2.retry")} icon="refresh" onClick={atlas.refresh} />
                </>
              }
            >
              <Match when={atlas.genesisKnowledge.loading}>
                <p role="status">{language.t("orchestra.atlas.genesis.knowledge.loading")}</p>
              </Match>
              <Match when={result()?.kind === "not-configured"}>
                <p role="status">{language.t("orchestra.atlas.genesis.knowledge.notConfigured")}</p>
                <p>{language.t("orchestra.atlas.v2.library.scopeNote")}</p>
                <Show when={atlas.model()?.R.catalog}>
                  {(catalog) => (
                    <AtlasLink href={investigationHref(atlas.route(), "explore", { surface: "map" })}>
                      {language.t("orchestra.atlas.v2.library.openMap", { count: catalog().coverage.extraction.trackedFiles })}
                      <Icon name="arrow" />
                    </AtlasLink>
                  )}
                </Show>
                <AtlasLink href={investigationHref(atlas.route(), "facts")}>
                  {language.t("orchestra.atlas.v2.library.openFacts")}
                  <Icon name="arrow" />
                </AtlasLink>
              </Match>
              <Match when={result()?.kind === "unsupported"}>
                <p role="alert">{language.t("orchestra.atlas.genesis.knowledge.unsupported")}</p>
                <p>{language.t("orchestra.atlas.genesis.knowledge.unsupportedHint")}</p>
                <AtlasLink href={investigationHref(atlas.route(), "facts")}>
                  {language.t("orchestra.atlas.v2.library.openFacts")}
                  <Icon name="arrow" />
                </AtlasLink>
              </Match>
              <Match when={unavailable()}>
                <p role="alert">{language.t("orchestra.atlas.genesis.knowledge.unavailable")}</p>
                <p>{language.t("orchestra.atlas.genesis.knowledge.verificationBlocked")}</p>
                <details>
                  <summary>{language.t("orchestra.atlas.genesis.knowledge.errorDetail")}</summary>
                  <p>{unavailable()?.message}</p>
                </details>
                <Btn
                  label={language.t("orchestra.atlas.v2.retry")}
                  icon="refresh"
                  onClick={atlas.refresh}
                />
              </Match>
            </Switch>
            <Show when={result()?.kind === "not-configured"}>
              <LibraryOrientation />
            </Show>
          </div>
        }
      >
        {(knowledge) => (
          <div ref={nav.bindFocus}>
            <Show when={nav.query().gdoc} fallback={<LibraryIndex index={index()} nav={nav} />}>
              <AtlasDocumentReader index={index()} generation={knowledge.generation} nav={nav} />
            </Show>
          </div>
        )}
      </Show>
    </section>
  )
}

function LibraryOrientation() {
  const atlas = useAtlas()
  const language = useLanguage()
  return (
    <aside class="atr-orientation">
      <span class="atr-orientation-mark"><Icon name="atlas" /></span>
      <div>
        <strong>{language.t("orchestra.atlas.home.entryTitle")}</strong>
        <p>{language.t("orchestra.atlas.home.entryHint")}</p>
      </div>
      <AtlasLink href={investigationHref(atlas.route(), "overview")}>
        {language.t("orchestra.atlas.home.entryAction")}
        <Icon name="arrow" />
      </AtlasLink>
    </aside>
  )
}

function LibraryIndex(props: { index: IndexedGenesis; nav: ReadingNavigation }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const nav = props.nav
  const number = (value: number) => value.toLocaleString(language.intl())
  const term = () => nav.query().q?.trim().toLowerCase() ?? ""
  const topic = () => nav.query().gscope ?? ""
  const documents = createMemo(() => {
    const items = topic() ? (props.index.documentsByScope.get(topic()) ?? []) : props.index.indexed
    const query = term()
    return query ? items.filter((item) => item.search.includes(query)) : items
  })
  const observations = createMemo(() => {
    const query = term()
    return documents().flatMap(({ document, sources }) => sources.flatMap((source) => {
      const items = query && !source.path.toLowerCase().includes(query)
        ? source.observations.filter((item) => item.text.toLowerCase().includes(query))
        : source.observations
      return items.map((item) => ({ document, source, item }))
    }))
  })
  const collection = () => {
    const list = nav.query().glist
    if (list === "documents" || list === "observations") return list
    return observations().length ? "observations" : "documents"
  }
  const topics = () => [...props.index.documentsByScope]
  const controls: { search?: HTMLInputElement } = {}
  const clearPages = { "n-reading-observations": "", "n-reading-documents": "" }
  const topicHref = (gscope: string) => nav.href({ ...nav.clear, ...clearPages, gscope })
  const tabs = [
    { id: "observations", label: "orchestra.atlas.reading.observations", size: () => observations().length },
    { id: "documents", label: "orchestra.atlas.genesis.knowledge.documents", size: () => documents().length },
  ] as const
  return (
    <div class="atr-index">
      <header class="atr-intro">
        <h1>{language.t("orchestra.atlas.reading.title")}</h1>
        <p class="atr-intro-description">{language.t("orchestra.atlas.genesis.knowledge.subtitle")}</p>
        <p class="atr-meta">
          <span>
            {props.index.indexed.length === 1
              ? language.t("orchestra.atlas.reading.singleDocument")
              : language.t("orchestra.atlas.genesis.knowledge.count", { count: number(props.index.indexed.length) })}
          </span>
          <span>
            {props.index.observations === 1
              ? language.t("orchestra.atlas.genesis.knowledge.singleObservation")
              : language.t("orchestra.atlas.genesis.knowledge.observations", {
                  count: number(props.index.observations),
                })}
          </span>
        </p>
        <label class="atr-search">
          <Icon name="search" />
          <input
            type="search"
            id="list-search"
            ref={(element) => (controls.search = element)}
            value={nav.query().q ?? ""}
            aria-label={language.t("orchestra.atlas.genesis.knowledge.search")}
            placeholder={language.t("orchestra.atlas.genesis.knowledge.search")}
            onInput={(event) => atlas.setQuery({ ...clearPages, glist: "", q: event.currentTarget.value }, true)}
          />
        </label>
        <LibraryOrientation />
      </header>
      <div class="atr-columns">
        <aside class="atr-topics">
          <h2>{language.t("orchestra.atlas.reading.topics")}</h2>
          <nav aria-label={language.t("orchestra.atlas.reading.topics")}>
            <AtlasLink href={topicHref("")} current={!topic()}>
              <span>{language.t("orchestra.atlas.reading.allTopics")}</span>
            </AtlasLink>
            <For each={topics()}>
              {([key, items]) => (
                <AtlasLink href={topicHref(key)} current={topic() === key}>
                  <span>{language.t(topicLabels[items[0].document.scope])}</span>
                </AtlasLink>
              )}
            </For>
          </nav>
          <select
            aria-label={language.t("orchestra.atlas.reading.topics")}
            value={topic()}
            onChange={(event) => atlas.go(topicHref(event.currentTarget.value))}
          >
            <option value="">{language.t("orchestra.atlas.reading.allTopics")}</option>
            <For each={topics()}>
              {([key, items]) => (
                <option value={key}>
                  {language.t(topicLabels[items[0].document.scope])}
                </option>
              )}
            </For>
          </select>
        </aside>
        <div class="atr-collection">
          <nav class="atr-tabs" aria-label={language.t("orchestra.atlas.reading.title")}>
            <For each={tabs}>
              {(tab) => (
                <AtlasLink href={nav.href({ ...nav.clear, glist: tab.id })} current={collection() === tab.id}>
                  {language.t(tab.label)} <small>{number(tab.size())}</small>
                </AtlasLink>
              )}
            </For>
          </nav>
          <Show
            when={collection() === "observations"}
            fallback={
              <Seven id="reading-documents" first={10} rows={documents()}>
                {({ document }) => (
                  <AtlasLink class="atr-row atr-forward" href={nav.href({ ...nav.clear, gdoc: document.artifact })}>
                    <span class="atr-row-body">
                      <strong>{document.title}</strong>
                      <small>{language.t(topicLabels[document.scope])}</small>
                    </span>
                    <Icon name="chev" />
                  </AtlasLink>
                )}
              </Seven>
            }
          >
            <Seven id="reading-observations" first={8} rows={observations()}>
              {({ document, source, item }) => (
                <AtlasLink
                  class="atr-row atr-forward"
                  href={nav.href({
                    ...nav.clear,
                    gdoc: document.artifact,
                    gsource: source.id,
                    gitem: item.id,
                    gfrom: "results",
                  })}
                >
                  <span class="atr-row-body">
                    <strong>{item.text}</strong>
                    <span class="atr-row-origin">{language.t("orchestra.atlas.home.observationFrom", { document: document.title })}</span>
                    <small>
                      {language.t(`orchestra.atlas.genesis.knowledge.kind.${item.kind}`)}
                      <i /> <code>{source.path}</code>
                    </small>
                  </span>
                  <Icon name="chev" />
                </AtlasLink>
              )}
            </Seven>
          </Show>
          <Show when={collection() === "observations" ? !observations().length : !documents().length}>
            <div class="atr-empty">
              <p role="status">{language.t("orchestra.atlas.explore.nothing")}</p>
              <Show when={term() || topic()}>
                <Btn
                  label={language.t("orchestra.atlas.v2.filter.clear")}
                  onClick={() => {
                    atlas.setQuery({ ...clearPages, q: "", gscope: "" }, true)
                    queueMicrotask(() => controls.search?.focus())
                  }}
                />
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </div>
  )
}
