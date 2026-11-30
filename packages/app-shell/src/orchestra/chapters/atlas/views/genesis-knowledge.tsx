import { createMemo, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { atlasHref } from "../atlas-route"
import { Seven } from "../kit/controls"
import { num } from "../kit/format"
import { AtlasLink } from "../kit/text"

export function GenesisKnowledgeStatus(props: { heading?: boolean } = {}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const count = () => {
    const result = atlas.genesisKnowledge.loading ? undefined : atlas.genesisKnowledge()
    return result?.kind === "knowledge" ? result.documents.length : undefined
  }
  const link = (total: number) => (
    <AtlasLink href={atlasHref("explore")}>
      {language.t("orchestra.atlas.genesis.knowledge.count", { count: num(total) })}
    </AtlasLink>
  )
  return (
    <>
      <Show when={count()}>
        {(total) => <Show when={props.heading} fallback={<p>{link(total())}</p>}><h1>{link(total())}</h1></Show>}
      </Show>
      <GenesisKnowledgeNotice />
    </>
  )
}

export function GenesisKnowledgeNotice() {
  const atlas = useAtlas()
  const language = useLanguage()
  return (
    <>
      <Show when={atlas.genesisKnowledge.loading}>
        <p role="status">{language.t("orchestra.atlas.genesis.knowledge.loading")}</p>
      </Show>
      <Show when={!atlas.genesisKnowledge.loading && atlas.genesisKnowledge()?.kind === "unavailable"}>
        <p role="alert">{language.t("orchestra.atlas.genesis.knowledge.unavailable")}</p>
      </Show>
    </>
  )
}

export function GenesisKnowledgeResults(props: { query: string }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const knowledge = () => {
    const result = atlas.genesisKnowledge.loading ? undefined : atlas.genesisKnowledge()
    return result?.kind === "knowledge" ? result : undefined
  }
  const indexed = createMemo(() => knowledge()?.documents.map((document) => ({
    document,
    search: [document.title, document.key, document.scope, document.text, ...document.inputs.map((input) => input.key)]
      .join("\n")
      .toLowerCase(),
  })) ?? [])
  const matches = createMemo(() => indexed().filter((item) => !props.query || item.search.includes(props.query)))
  return (
    <Show when={knowledge()} keyed>
      {(active) => (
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
                      <h4>{language.t("orchestra.atlas.genesis.knowledge.origin")}</h4>
                      <dl>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.root")}</dt><dd><code>{active.generation}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.scope", { layer: document.layer })}</dt><dd><code>{document.scope}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.manifest")}</dt><dd><code>{document.manifest}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.artifact")}</dt><dd><code>{document.artifact}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.result")}</dt><dd><code>{document.result}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.body")}</dt><dd><code>{document.body}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.receipt")}</dt><dd><code>{document.receipt}</code></dd>
                        <dt>{language.t("orchestra.atlas.genesis.knowledge.reviews")}</dt>
                        <dd>
                          <For each={document.reviews}>
                            {(review) => (
                              <details>
                                <summary>{review.reviewer} · <code>{review.hash}</code></summary>
                                <p>{review.provenance}</p>
                              </details>
                            )}
                          </For>
                        </dd>
                      </dl>
                      <p>{document.authority}</p>
                      <ul><For each={document.evidence}>{(evidence) => <li>{evidence}</li>}</For></ul>
                      <details>
                        <summary>{language.t("orchestra.atlas.genesis.knowledge.inputs")}</summary>
                        <ul>
                          <For each={document.inputs}>
                            {(input) => <li><code>{input.key}</code> · <code>{input.version}</code></li>}
                          </For>
                        </ul>
                      </details>
                      <h4>{language.t("orchestra.atlas.genesis.knowledge.limits")}</h4>
                      <ul><For each={document.gaps}>{(gap) => <li>{gap}</li>}</For></ul>
                      <pre style={{ "white-space": "pre-wrap", "overflow-wrap": "anywhere" }}>{document.text}</pre>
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
      )}
    </Show>
  )
}

export function GenesisKnowledgeOnly() {
  const atlas = useAtlas()
  const language = useLanguage()
  const query = () => atlas.route().query.q ?? ""
  return (
    <div class="at-page wide">
      <Show when={atlas.route().view === "explore"} fallback={<GenesisKnowledgeStatus heading />}>
        <h1>{language.t("orchestra.atlas.explore.title")}</h1>
        <label class="at-search">
          <input
            type="search"
            aria-label={language.t("orchestra.atlas.genesis.knowledge.search")}
            placeholder={language.t("orchestra.atlas.genesis.knowledge.search")}
            value={query()}
            onInput={(event) => atlas.setQuery({ q: event.currentTarget.value }, true)}
          />
        </label>
        <GenesisKnowledgeNotice />
        <GenesisKnowledgeResults query={query().trim().toLowerCase()} />
      </Show>
    </div>
  )
}
