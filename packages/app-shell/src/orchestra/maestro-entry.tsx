import { Icon } from "@orchestra/ui/icon"
import { For, Show } from "solid-js"
import type { CommandPaletteEntry } from "@/components/command-palette"
import { useLanguage } from "@/context/language"
import { getRelativeTime } from "@/utils/time"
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
  let searchInput: HTMLInputElement | undefined
  return (
    <section class="mx-page maestro-entry" aria-label={language.t("orchestra.governance.title")}>
      <div class="mx-inner maestro-entry-inner">
        <header class="mx-heading maestro-entry-heading">
          <div class="maestro-entry-title">
            <div class="mx-eyebrow" dir="auto" title={props.scope}>
              {props.scope}
            </div>
            <h1>{language.t("orchestra.governance.title")}</h1>
            <p>{language.t("orchestra.governance.entry.description")}</p>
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

        <div class="mx-card maestro-entry-workspace">
          <div class="maestro-entry-intro">
            <h2>{language.t("orchestra.governance.entry.choose")}</h2>
            <label class="mx-search maestro-entry-search">
              <Icon name="magnifying-glass" size="small" />
              <input
                ref={(element) => { searchInput = element }}
                type="search"
                dir="auto"
                aria-label={language.t("orchestra.governance.entry.search")}
                placeholder={language.t("orchestra.governance.entry.search")}
                value={props.query}
                onInput={(event) => props.onQuery(event.currentTarget.value)}
              />
            </label>
            <Show when={props.query.trim()}>
              <button type="button" class="mx-btn maestro-entry-clear" onClick={() => {
                props.onQuery("")
                searchInput?.focus()
              }}>
                {language.t("common.clear")}
              </button>
            </Show>
          </div>
          <div class="maestro-entry-conversations" aria-busy={props.loading}>
            <Show
              when={!props.failed}
              fallback={
                <div class="mx-empty maestro-entry-empty" role="alert">
                  <span class="mx-mark">
                    <Icon name="warning" size="small" />
                  </span>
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
                  <div class="mx-empty maestro-entry-empty" role="status">
                    <span class="mx-mark">
                      <Icon name="bubble-5" size="small" />
                    </span>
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
                            <strong dir="auto" title={entry.title}>{entry.title}</strong>
                            <span dir={entry.description ? "auto" : "ltr"} title={entry.description ?? entry.directory}>{entry.description ?? entry.directory}</span>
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
          <footer class="mx-card-foot maestro-entry-footer">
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
