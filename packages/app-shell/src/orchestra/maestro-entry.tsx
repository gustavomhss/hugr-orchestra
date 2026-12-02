import { Icon } from "@orchestra/ui/icon"
import { For, Show } from "solid-js"
import type { CommandPaletteEntry } from "@/components/command-palette"
import { useLanguage } from "@/context/language"
import { getRelativeTime } from "@/utils/time"
import { avatarUrl } from "./avatars"
import "./maestro-entry.css"

/** Conversation discovery uses the existing server search; opening an item only changes the view. */
export default function MaestroEntry(props: {
  scope: string
  query: string
  entries: readonly CommandPaletteEntry[]
  loading: boolean
  failed: boolean
  onQuery: (value: string) => void
  onRetry: () => void
  onSelect: (entry: CommandPaletteEntry) => void
  onChat: () => void
  onAgents: () => void
  onDraft?: () => void
}) {
  const language = useLanguage()
  return (
    <section class="maestro-entry" aria-label={language.t("orchestra.governance.title")}>
      <div class="maestro-entry-inner">
        <header class="maestro-entry-heading">
          <div class="maestro-entry-identity">
            <img class="maestro-entry-portrait" src={avatarUrl("lib:seat-maestro")} alt="" />
            <div>
              <div class="maestro-entry-titleline">
                <h1>{language.t("orchestra.governance.title")}</h1>
                <span class="maestro-entry-scope" title={props.scope} dir="auto">
                  {props.scope}
                </span>
              </div>
              <p>{language.t("orchestra.governance.entry.eyebrow")}</p>
            </div>
          </div>
          <div class="maestro-entry-heading-actions">
            <button type="button" class="mx-btn" classList={{ primary: !props.onDraft }} onClick={props.onChat}>
              <Icon name="plus" size="small" />
              {language.t("orchestra.governance.entry.chat")}
            </button>
            <Show when={props.onDraft}>
              {(resume) => (
                <button type="button" class="mx-btn primary" onClick={resume()}>
                  {language.t("orchestra.governance.entry.return")}
                  <Icon name="arrow-right" size="small" />
                </button>
              )}
            </Show>
          </div>
        </header>

        <div class="maestro-entry-workspace">
          <div class="maestro-entry-intro">
            <div>
              <h2>{language.t("orchestra.governance.entry.choose")}</h2>
              <p>{language.t("orchestra.governance.entry.description")}</p>
            </div>
          </div>
          <div class="maestro-entry-searchbar">
            <label class="maestro-entry-search">
              <Icon name="magnifying-glass" size="small" />
              <input
                type="search"
                aria-label={language.t("orchestra.governance.entry.search")}
                placeholder={language.t("orchestra.governance.entry.search")}
                value={props.query}
                onInput={(event) => props.onQuery(event.currentTarget.value)}
              />
            </label>
          </div>
          <div class="maestro-entry-conversations" aria-busy={props.loading}>
            <Show
              when={!props.failed}
              fallback={
                <div class="maestro-entry-empty" role="alert">
                  <Icon name="warning" size="large" />
                  <strong>{language.t("orchestra.governance.entry.choose.failed")}</strong>
                  <button type="button" class="mx-btn" onClick={props.onRetry}>
                    {language.t("orchestra.governance.entry.retry")}
                  </button>
                </div>
              }
            >
              <Show
                when={props.entries.length}
                fallback={
                  <div class="maestro-entry-empty" role="status">
                    <Icon name="bubble-5" size="large" />
                    <strong>{language.t(props.loading ? "common.loading" : "palette.empty")}</strong>
                  </div>
                }
              >
                <ul aria-label={language.t("orchestra.governance.entry.choose")}>
                  <For each={props.entries}>
                    {(entry) => (
                      <li>
                        <button type="button" class="maestro-conversation" onClick={() => props.onSelect(entry)}>
                          <span class="maestro-conversation-mark">
                            <Icon name="bubble-5" size="small" />
                          </span>
                          <span class="maestro-conversation-content">
                            <strong dir="auto">{entry.title}</strong>
                            <span dir="auto">{entry.description ?? entry.directory}</span>
                          </span>
                          <Show
                            when={entry.updated !== undefined && Number.isFinite(new Date(entry.updated).getTime())}
                          >
                            <time dateTime={new Date(entry.updated!).toISOString()}>
                              {getRelativeTime(new Date(entry.updated!).toISOString(), language.t)}
                            </time>
                          </Show>
                          <Icon name="arrow-right" size="small" />
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Show>
          </div>
          <footer class="maestro-entry-footer">
            <span>
              <Icon name="settings-gear" size="small" />
              {language.t("orchestra.governance.entry.settings")}
            </span>
            <button type="button" class="mx-link" onClick={props.onAgents}>
              {language.t("orchestra.governance.entry.team")}
              <Icon name="arrow-right" size="small" />
            </button>
          </footer>
        </div>
      </div>
    </section>
  )
}
