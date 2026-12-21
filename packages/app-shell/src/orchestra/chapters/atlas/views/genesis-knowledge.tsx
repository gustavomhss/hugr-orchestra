import { createMemo, createSignal, For, Show } from "solid-js"
import { Dynamic } from "solid-js/web"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { atlasHref, type AtlasQueryPatch } from "../atlas-route"
import { Btn, Seven } from "../kit/controls"
import { Icon } from "../kit/chips"
import { num } from "../kit/format"
import { AtlasLink } from "../kit/text"
import { indexGenesis, type IndexedGenesis, type IndexedGenesisDocument } from "./genesis-index"
import "./genesis-library.css"

const scopeLabels = {
  "orchestra.s1": "orchestra.atlas.genesis.knowledge.scope.s1",
  "orchestra.interfaces": "orchestra.atlas.genesis.knowledge.scope.s2",
  "orchestra.s3.agents": "orchestra.atlas.genesis.knowledge.scope.s3",
  "atlas-continuity-rag-genesis": "orchestra.atlas.genesis.knowledge.scope.s4",
  "s5-isolated-20261129": "orchestra.atlas.genesis.knowledge.scope.s5",
} as const

export function GenesisKnowledgeStatus(props: { heading?: boolean } = {}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const count = () => {
    const result = atlas.genesisKnowledge.loading ? undefined : atlas.genesisKnowledge()
    return result?.kind === "knowledge" ? result.documents.length : undefined
  }
  const link = (total: number) => (
    <AtlasLink href={atlasHref("explore", "", { corpus: "genesis" })}>
      {language.t("orchestra.atlas.genesis.knowledge.count", { count: num(total) })}
    </AtlasLink>
  )
  return (
    <>
      <Show when={count()}>
        {(total) => (
          <Show when={props.heading} fallback={<p>{link(total())}</p>}>
            <h1>{link(total())}</h1>
          </Show>
        )}
      </Show>
      <GenesisKnowledgeNotice heading={props.heading} />
    </>
  )
}

export function GenesisKnowledgeNotice(props: { heading?: boolean } = {}) {
  const atlas = useAtlas()
  const language = useLanguage()
  return (
    <>
      <Show when={atlas.genesisKnowledge.loading}>
        <Dynamic component={props.heading ? "h1" : "p"} role="status">
          {language.t("orchestra.atlas.genesis.knowledge.loading")}
        </Dynamic>
      </Show>
      <Show when={!atlas.genesisKnowledge.loading && atlas.genesisKnowledge()?.kind === "unavailable"}>
        <p role="alert">{language.t("orchestra.atlas.genesis.knowledge.unavailable")}</p>
      </Show>
    </>
  )
}

export function GenesisKnowledgeResults(props: { query: string; inline?: boolean }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const knowledge = () => {
    const result = atlas.genesisKnowledge.loading ? undefined : atlas.genesisKnowledge()
    return result?.kind === "knowledge" ? result : undefined
  }
  const index = createMemo(() => indexGenesis(knowledge()?.documents ?? []))
  const query = () => atlas.route().query
  const scoped = () => index().documentsByScope.get(query().gscope) ?? index().indexed
  const selected = () => index().indexed.find((item) => item.document.artifact === query().gdoc)
  const matches = createMemo(() => scoped().filter((item) => !props.query || item.search.includes(props.query)))
  const observations = createMemo(() =>
    !props.query
      ? []
      : matches().flatMap(({ document, sources }) =>
          sources.flatMap((source) =>
            source.observations
              .filter((item) => `${item.text} ${source.path}`.toLowerCase().includes(props.query))
              .map((item) => ({ document, source, item })),
          ),
        ),
  )
  const link = (patch: AtlasQueryPatch) => atlasHref("explore", "", { ...query(), surface: "knowledge", corpus: "genesis", ...patch })
  const clearSelection = { gdoc: "", gsource: "", gitem: "", gsection: "", gexcerpt: "" }
  return (
    <Show when={knowledge()} keyed>
      {(active) =>
        props.inline ? (
          <section class="at-panel">
            <header class="at-panel-head">
              <h3>{language.t("orchestra.atlas.genesis.knowledge.count", { count: num(matches().length) })}</h3>
            </header>
            <Seven id="genesis-knowledge" rows={matches()} first={12}>
              {({ document }) => {
                const [open, setOpen] = createSignal(false)
                return (
                  <details class="at-panel" onToggle={(event) => setOpen(event.currentTarget.open)}>
                    <summary>{document.title} · <code>{document.key}</code></summary>
                    <Show when={open()}>
                      <div class="at-reasoning" style={{ "overflow-wrap": "anywhere" }}>
                        <GenesisDocumentEvidence generation={active.generation} document={document} />
                      </div>
                    </Show>
                  </details>
                )
              }}
            </Seven>
            <Show when={matches().length === 0}>
              <div class="at-band-empty">{language.t("orchestra.atlas.explore.nothing")}</div>
            </Show>
          </section>
        ) : (
          <section class="atg-library-results">
            <Show when={!selected()}>
              <header class="atg-result-heading">
                <div>
                  <h3>{language.t("orchestra.atlas.genesis.knowledge.count", { count: num(matches().length) })}</h3>
                  <Show when={index().observations}>
                    <span>
                      {index().observations === 1
                        ? language.t("orchestra.atlas.genesis.knowledge.singleObservation")
                        : language.t("orchestra.atlas.genesis.knowledge.observations", { count: num(index().observations) })}
                    </span>
                  </Show>
                </div>
                <label class="atg-scope-filter">
                  <span>{language.t("orchestra.atlas.genesis.knowledge.topic")}</span>
                  <select
                    value={query().gscope ?? ""}
                    onChange={(event) => atlas.go(link({ ...clearSelection, gscope: event.currentTarget.value }))}
                  >
                    <option value="">{language.t("orchestra.atlas.explore.group.all")}</option>
                    <For each={[...index().documentsByScope]}>
                      {([scope, documents]) => (
                        <option value={scope}>
                          {language.t(scopeLabels[documents[0].document.scope])} ({num(documents.length)})
                        </option>
                      )}
                    </For>
                  </select>
                </label>
              </header>
            </Show>
            <Show when={selected()} keyed>
              {(item) => (
                <section class="atg-reader">
                  <header>
                    <AtlasLink class="atg-back" href={link(clearSelection)}>
                      <Icon name="back" />
                      {language.t("orchestra.atlas.genesis.knowledge.back")}
                    </AtlasLink>
                    <span>{language.t(scopeLabels[item.document.scope])}</span>
                    <h2
                      tabindex="-1"
                      ref={(heading) => queueMicrotask(() => {
                        if (!heading.isConnected) return
                        heading.focus({ preventScroll: true })
                        heading.parentElement?.scrollIntoView({ block: "nearest" })
                      })}
                    >
                      {item.document.title}
                    </h2>
                  </header>
                  <GenesisDocumentNodes item={item} index={index()} />
                  <details class="at-reasoning">
                    <summary>{language.t("orchestra.atlas.genesis.knowledge.origin")}</summary>
                    <GenesisDocumentEvidence generation={active.generation} document={item.document} />
                  </details>
                </section>
              )}
            </Show>
            <Show when={!selected()}>
              <Show when={observations().length}>
                <h4>{language.t("orchestra.atlas.genesis.knowledge.matchingObservations")}</h4>
                <Seven id="genesis-search-observations" rows={observations()} first={8}>
                  {({ document, source, item }) => (
                    <AtlasLink
                      class="atg-result"
                      href={link({ ...clearSelection, gdoc: document.artifact, gsource: source.id, gitem: item.id })}
                    >
                      <Icon name="fact" />
                      <span>
                        <strong>{item.text}</strong>
                        <small>{source.path}</small>
                      </span>
                    </AtlasLink>
                  )}
                </Seven>
              </Show>
              <Show when={props.query && matches().length > 0}>
                <h4>{language.t("orchestra.atlas.genesis.knowledge.documents")}</h4>
              </Show>
              <Seven id="genesis-knowledge" rows={matches()} first={12}>
                {({ document }) => (
                  <AtlasLink class="atg-result" href={link({ ...clearSelection, gdoc: document.artifact })}>
                    <Icon name="fact" />
                    <span>
                      <strong>{document.title}</strong>
                      <small>{language.t(scopeLabels[document.scope])}</small>
                    </span>
                  </AtlasLink>
                )}
              </Seven>
              <Show when={matches().length === 0}>
                <div class="at-band-empty">{language.t("orchestra.atlas.explore.nothing")}</div>
              </Show>
            </Show>
          </section>
      )}
    </Show>
  )
}

export function GenesisDocumentEvidence(props: { generation: string; document: IndexedGenesisDocument["document"] }) {
  const language = useLanguage()
  return (
    <>
      <dl>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.root")}</dt>
        <dd>
          <code>{props.generation}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.scope", { layer: props.document.layer })}</dt>
        <dd>
          <code>{props.document.scope}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.manifest")}</dt>
        <dd>
          <code>{props.document.manifest}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.artifact")}</dt>
        <dd>
          <code>{props.document.artifact}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.result")}</dt>
        <dd>
          <code>{props.document.result}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.body")}</dt>
        <dd>
          <code>{props.document.body}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.receipt")}</dt>
        <dd>
          <code>{props.document.receipt}</code>
        </dd>
        <dt>{language.t("orchestra.atlas.genesis.knowledge.reviews")}</dt>
        <dd>
          <For each={props.document.reviews}>
            {(review) => (
              <details>
                <summary>
                  {review.reviewer} · <code>{review.hash}</code>
                </summary>
                <p>{review.provenance}</p>
              </details>
            )}
          </For>
        </dd>
      </dl>
      <p>{props.document.authority}</p>
      <ul>
        <For each={props.document.evidence}>{(evidence) => <li>{evidence}</li>}</For>
      </ul>
      <details>
        <summary>{language.t("orchestra.atlas.genesis.knowledge.inputs")}</summary>
        <ul>
          <For each={props.document.inputs}>
            {(input) => (
              <li>
                <code>{input.key}</code> · <code>{input.version}</code>
              </li>
            )}
          </For>
        </ul>
      </details>
      <h4>{language.t("orchestra.atlas.genesis.knowledge.limits")}</h4>
      <ul>
        <For each={props.document.gaps}>{(gap) => <li>{gap}</li>}</For>
      </ul>
      <pre style={{ "white-space": "pre-wrap", "overflow-wrap": "anywhere" }}>{props.document.text}</pre>
    </>
  )
}

function GenesisDocumentNodes(props: { item: IndexedGenesisDocument; index: IndexedGenesis }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const query = () => atlas.route().query
  const link = (patch: AtlasQueryPatch) => atlasHref("explore", "", { ...query(), surface: "knowledge", corpus: "genesis", ...patch })
  const source = () => props.item.sources.find((source) => source.id === query().gsource)
  const item = () => source()?.observations.find((observation) => observation.id === query().gitem)
  const section = () => props.item.sections.find((section) => section.id === query().gsection)
  const excerpt = () => source()?.evidence.find((_, index) => String(index + 1) === query().gexcerpt)
  const references = createMemo(() => {
    const cited = new Set([...props.item.document.text.matchAll(/`([a-zA-Z0-9_.:-]+)`/g)].map((match) => match[1]))
    return props.index.indexed.filter((other) => other !== props.item && cited.has(other.document.key))
  })
  return (
    <div class="atg-reader-body">
      <Show when={source()} keyed>
        {(entry) => (
          <Show when={item()} keyed>
            {(observation) => (
              <section class="atg-evidence" aria-label={language.t("orchestra.atlas.genesis.knowledge.observation")}>
                <small>{language.t(`orchestra.atlas.genesis.knowledge.kind.${observation.kind}`)}</small>
                <h3>{observation.text}</h3>
                <p>
                  {language.t(
                    entry.evidence.length
                      ? "orchestra.atlas.genesis.knowledge.recordEvidence"
                      : "orchestra.atlas.genesis.knowledge.noExcerpt",
                  )}
                </p>
                <ul>
                  <For each={entry.evidence}>
                    {(evidence, index) => (
                      <li>
                        <AtlasLink href={link({ gexcerpt: String(index() + 1) })} current={evidence === excerpt()}>
                          {entry.path}:{evidence.start_line}–{evidence.end_line}
                        </AtlasLink>
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={excerpt()} keyed>
                  {(evidence) => (
                    <figure
                      class="atg-quote"
                      ref={(quote) => queueMicrotask(() => quote.isConnected && quote.scrollIntoView({ block: "nearest" }))}
                    >
                      <figcaption>{entry.path}:{evidence.start_line}–{evidence.end_line}</figcaption>
                      <pre tabindex="0">{evidence.quote}</pre>
                    </figure>
                  )}
                </Show>
              </section>
            )}
          </Show>
        )}
      </Show>
      <Show when={props.item.sources.length}>
        <h4>{language.t("orchestra.atlas.genesis.knowledge.sourceRecords")}</h4>
        <div class="at-typechips">
          <For each={props.item.sources}>
            {(entry) => (
              <AtlasLink
                class={source() === entry ? "at-typechip on" : "at-typechip"}
                href={link({ gsource: entry.id, gitem: "", gexcerpt: "" })}
              >
                {entry.path}
              </AtlasLink>
            )}
          </For>
        </div>
      </Show>
      <Show when={source()} keyed>
        {(entry) => (
          <div class="at-panel">
            <h4>{entry.path}</h4>
            <details>
              <summary>{language.t("orchestra.atlas.genesis.knowledge.artifact")}</summary>
              <code>{entry.git_blob_sha}</code>
            </details>
            <Seven id="genesis-observations" rows={entry.observations} first={12}>
              {(observation) => (
                <p>
                  <AtlasLink href={link({ gitem: observation.id, gexcerpt: "" })} current={item() === observation}>
                    {observation.text}
                  </AtlasLink>
                </p>
              )}
            </Seven>

          </div>
        )}
      </Show>
      <Show when={props.item.sections.length}>
        <h4>{language.t("orchestra.atlas.genesis.knowledge.sections")}</h4>
        <ul>
          <For each={props.item.sections}>
            {(entry) => (
              <li>
                <AtlasLink href={link({ gsection: entry.id })} current={section() === entry}>
                  {entry.title}
                </AtlasLink>
              </li>
            )}
          </For>
        </ul>
        <Show when={section()} keyed>
          {(entry) => <pre style={{ "white-space": "pre-wrap" }}>{entry.text}</pre>}
        </Show>
      </Show>
      <Show when={references().length}>
        <h4>{language.t("orchestra.atlas.genesis.knowledge.references")}</h4>
        <ul>
          <For each={references()}>
            {(other) => (
              <li>
                <AtlasLink
                  href={link({
                    gscope: other.document.scope,
                    gdoc: other.document.artifact,
                    gsource: "",
                    gitem: "",
                    gsection: "",
                    gexcerpt: "",
                    q: "",
                  })}
                >
                  {other.document.title} · <code>{other.document.key}</code>
                </AtlasLink>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  )
}

export function GenesisKnowledgeOnly(props: { showCodeMap?: boolean }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const query = () => atlas.route().query.q ?? ""
  const result = () => (atlas.genesisKnowledge.loading ? undefined : atlas.genesisKnowledge())
  return (
    <div class="atg-library">
      <header class="atg-library-header">
        <h1>{language.t("orchestra.atlas.narrative.surface.knowledge")}</h1>
        <p>{language.t("orchestra.atlas.genesis.knowledge.subtitle")}</p>
        <Show when={props.showCodeMap}>
          <AtlasLink href={atlasHref("explore", "", { surface: "map" })}>
            {language.t("orchestra.atlas.narrative.surface.map")}
          </AtlasLink>
        </Show>
      </header>
      <Show when={!atlas.genesisKnowledge.loading && result()?.kind === "knowledge"}>
        <label class="at-search atg-search">
          <Icon name="search" />
          <input
            type="search"
            id="list-search"
            aria-label={language.t("orchestra.atlas.genesis.knowledge.search")}
            placeholder={language.t("orchestra.atlas.genesis.knowledge.search")}
            value={query()}
            onInput={(event) =>
              atlas.setQuery(
                { q: event.currentTarget.value, gdoc: "", gsource: "", gitem: "", gsection: "", gexcerpt: "" },
                true,
              )
            }
          />
        </label>
      </Show>
      <Show when={result()?.kind !== "knowledge"}>
        <div class="atg-library-status">
          <GenesisKnowledgeNotice />
          <Show when={result()?.kind === "not-configured"}>
            <p role="status">{language.t("orchestra.atlas.genesis.knowledge.notConfigured")}</p>
          </Show>
          <Show when={result()?.kind === "unavailable"}>
            <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => atlas.refresh()} />
          </Show>
        </div>
      </Show>
      <GenesisKnowledgeResults query={query().trim().toLowerCase()} />
    </div>
  )
}
