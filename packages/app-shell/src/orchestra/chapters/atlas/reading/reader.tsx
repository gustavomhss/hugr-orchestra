import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js"
import { useLanguage } from "@/context/language"
import { Seven } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtlasLink } from "../kit/text"
import type { IndexedGenesis, IndexedGenesisDocument } from "../views/genesis-index"
import { GenesisDocumentEvidence } from "../views/genesis-knowledge"
import { topicLabels, type ReadingNavigation } from "./navigation"

export function AtlasDocumentReader(props: { index: IndexedGenesis; generation: string; nav: ReadingNavigation }) {
  const language = useLanguage()
  const nav = props.nav
  const selected = createMemo(() => props.index.indexed.find((entry) => entry.document.artifact === nav.query().gdoc))
  return (
    <article class="atr-reader" data-atlas-reading="reader">
      <Show
        when={selected()}
        keyed
        fallback={
          <>
            <BackLink href={nav.results()} label={language.t("orchestra.atlas.genesis.knowledge.back")} />
            <h1 tabindex="-1">{language.t("orchestra.atlas.reading.missing")}</h1>
          </>
        }
      >
        {(entry) => <DocumentPage entry={entry} index={props.index} generation={props.generation} nav={nav} />}
      </Show>
    </article>
  )
}

function DocumentPage(props: {
  entry: IndexedGenesisDocument
  index: IndexedGenesis
  generation: string
  nav: ReadingNavigation
}) {
  const language = useLanguage()
  const nav = props.nav
  const entry = props.entry
  const document = entry.document
  const source = () => entry.sources.find((item) => item.id === nav.query().gsource)
  const observation = () => source()?.observations.find((item) => item.id === nav.query().gitem)
  const section = () => entry.sections.find((item) => item.id === nav.query().gsection)
  const excerpt = () => source()?.evidence.find((_, index) => String(index + 1) === nav.query().gexcerpt)
  const invalid = () =>
    (nav.query().gsource && !source()) ||
    (nav.query().gitem && !observation()) ||
    (nav.query().gexcerpt && (!observation() || !excerpt())) ||
    (nav.query().gsection && !section())
  const docHref = () => nav.href({ gsource: "", gitem: "", gexcerpt: "", gsection: "", gfrom: "" })
  const trail = () =>
    (nav.query().gtrail ?? "")
      .split(",")
      .filter((key) => props.index.indexed.some((item) => item.document.artifact === key))
  const back = () => {
    if (excerpt())
      return { href: nav.href({ gexcerpt: "" }), label: language.t("orchestra.atlas.reading.backObservation") }
    if (observation() && nav.query().gfrom === "results")
      return { href: nav.results(), label: language.t("orchestra.atlas.genesis.knowledge.back") }
    if (observation() && nav.query().gfrom === "source")
      return { href: nav.href({ gitem: "", gexcerpt: "", gfrom: "" }), label: source()!.path }
    if (nav.query().gsource || nav.query().gsection || invalid())
      return { href: docHref(), label: language.t("orchestra.atlas.reading.backDocument") }
    const parents = trail()
    if (parents.length)
      return {
        href: nav.href({ ...nav.clear, gdoc: parents.at(-1), gtrail: parents.slice(0, -1).join(",") }),
        label: language.t("orchestra.atlas.reading.backDocument"),
      }
    return { href: nav.results(), label: language.t("orchestra.atlas.genesis.knowledge.back") }
  }
  const references = createMemo(() => {
    const keys = new Set([...document.text.matchAll(/`([a-zA-Z0-9_.:-]+)`/g)].map((match) => match[1]))
    return props.index.indexed.filter((item) => item !== entry && keys.has(item.document.key))
  })
  const disclosure = () => <Evidence generation={props.generation} entry={entry} source={source()} />
  return (
    <>
      <BackLink href={back().href} label={back().label} />
      <Switch>
        <Match when={invalid()}>
          <h1 tabindex="-1">{language.t("orchestra.atlas.reading.missing")}</h1>
        </Match>
        <Match when={excerpt()}>
          {(evidence) => (
            <>
              <p class="atr-context">{language.t("orchestra.atlas.reading.excerpt")}</p>
              <h1 tabindex="-1" class="atr-file-title">
                {source()?.path.split("/").at(-1)}
              </h1>
              <figure class="atr-code">
                <figcaption>
                  <Icon name="code" />
                  <span>
                    {source()?.path}:{evidence().start_line}–{evidence().end_line}
                  </span>
                </figcaption>
                <pre tabindex="0">{evidence().quote}</pre>
              </figure>
              <p class="atr-note">{language.t("orchestra.atlas.genesis.knowledge.recordEvidence")}</p>
              {disclosure()}
            </>
          )}
        </Match>
        <Match when={observation()}>
          {(item) => (
            <>
              <p class="atr-context">{language.t(`orchestra.atlas.genesis.knowledge.kind.${item().kind}`)}</p>
              <h1 tabindex="-1" class="atr-claim">
                {item().text}
              </h1>
              <AtlasLink class="atr-doc-link" href={docHref()}>
                <Icon name="fact" />
                {document.title}
              </AtlasLink>
              <section class="atr-section">
                <h2>{language.t("orchestra.atlas.reading.sourceExcerpts")}</h2>
                <p class="atr-note">
                  {language.t(
                    source()?.evidence.length
                      ? "orchestra.atlas.genesis.knowledge.recordEvidence"
                      : "orchestra.atlas.genesis.knowledge.noExcerpt",
                  )}
                </p>
                <For each={source()?.evidence}>
                  {(evidence, position) => (
                    <AtlasLink class="atr-source atr-forward" href={nav.href({ gexcerpt: String(position() + 1) })}>
                      <Icon name="code" />
                      <code>
                        {source()?.path}:{evidence.start_line}–{evidence.end_line}
                      </code>
                      <Icon name="arrow" />
                    </AtlasLink>
                  )}
                </For>
              </section>
              {disclosure()}
            </>
          )}
        </Match>
        <Match when={section()}>
          {(part) => (
            <>
              <p class="atr-context">{document.title}</p>
              <h1 tabindex="-1">{part().title}</h1>
              <div class="atr-prose">{part().text}</div>
              {disclosure()}
            </>
          )}
        </Match>
        <Match when={source()}>
          {(record) => (
            <>
              <p class="atr-context">{document.title}</p>
              <h1 tabindex="-1" class="atr-file-title">
                {record().path}
              </h1>
              <div class="atr-section">
                <h2>{language.t("orchestra.atlas.reading.observations")}</h2>
                <Seven id="reading-source" rows={record().observations}>
                  {(item) => (
                    <AtlasLink
                      class="atr-row atr-forward"
                      href={nav.href({ gitem: item.id, gexcerpt: "", gfrom: "source" })}
                    >
                      <span class="atr-row-body">
                        <strong>{item.text}</strong>
                        <small>{language.t(`orchestra.atlas.genesis.knowledge.kind.${item.kind}`)}</small>
                      </span>
                      <Icon name="chev" />
                    </AtlasLink>
                  )}
                </Seven>
                <Show when={!record().observations.length}>
                  <p class="atr-empty">{language.t("orchestra.atlas.explore.nothing")}</p>
                </Show>
              </div>
              {disclosure()}
            </>
          )}
        </Match>
        <Match when={true}>
          <p class="atr-context">{language.t(topicLabels[document.scope])}</p>
          <h1 tabindex="-1">{document.title}</h1>
          <Show when={entry.sources.length}>
            <section class="atr-section">
              <h2>{language.t("orchestra.atlas.genesis.knowledge.sourceRecords")}</h2>
              <Seven id="reading-sources" rows={entry.sources}>
                {(record) => (
                  <AtlasLink
                    class="atr-source atr-forward"
                    href={nav.href({ gsource: record.id, gitem: "", gexcerpt: "", gsection: "" })}
                  >
                    <Icon name="code" />
                    <code>{record.path}</code>
                    <Icon name="arrow" />
                  </AtlasLink>
                )}
              </Seven>
            </section>
          </Show>
          <Show when={entry.sections.length}>
            <section class="atr-section">
              <h2>{language.t("orchestra.atlas.genesis.knowledge.sections")}</h2>
              <For each={entry.sections}>
                {(part) => (
                  <AtlasLink
                    class="atr-row atr-forward"
                    href={nav.href({ gsection: part.id, gsource: "", gitem: "", gexcerpt: "" })}
                  >
                    <span>{part.title}</span>
                    <Icon name="chev" />
                  </AtlasLink>
                )}
              </For>
            </section>
          </Show>
          <Show when={!entry.sources.length && !entry.sections.length}>
            <div class="atr-prose">{document.text}</div>
          </Show>
          <Show when={references().length}>
            <section class="atr-section">
              <h2>{language.t("orchestra.atlas.genesis.knowledge.references")}</h2>
              <For each={references()}>
                {(item) => (
                  <AtlasLink
                    class="atr-row atr-forward"
                    href={nav.href({
                      ...nav.clear,
                      gdoc: item.document.artifact,
                      gtrail: [...trail(), document.artifact].join(","),
                    })}
                  >
                    <span>{item.document.title}</span>
                    <Icon name="chev" />
                  </AtlasLink>
                )}
              </For>
            </section>
          </Show>
          {disclosure()}
        </Match>
      </Switch>
    </>
  )
}

function Evidence(props: {
  generation: string
  entry: IndexedGenesisDocument
  source?: IndexedGenesisDocument["sources"][number]
}) {
  // Raw artifacts can be large. Mount the original evidence only while its disclosure is open.
  const [open, setOpen] = createSignal(false)
  const language = useLanguage()
  return (
    <details class="atr-provenance" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{language.t("orchestra.atlas.genesis.knowledge.origin")}</summary>
      <Show when={open()}>
        <Show when={props.source}>
          {(record) => (
            <dl>
              <dt>{language.t("orchestra.atlas.genesis.knowledge.artifact")}</dt>
              <dd>
                <code>
                  {record().path} @ {record().git_blob_sha}
                </code>
              </dd>
            </dl>
          )}
        </Show>
        <GenesisDocumentEvidence generation={props.generation} document={props.entry.document} />
      </Show>
    </details>
  )
}

function BackLink(props: { href: string; label: string }) {
  return (
    <AtlasLink class="atr-back" href={props.href}>
      <Icon name="back" />
      {props.label}
    </AtlasLink>
  )
}
