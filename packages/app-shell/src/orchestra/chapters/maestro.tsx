import { getFilename } from "@orchestra/core/util/path"
import { useNavigate, useSearchParams } from "@solidjs/router"
import { createMemo, createResource, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { createServerSessionEntries, type CommandPaletteEntry } from "@/components/command-palette"
import { useCommand } from "@/context/command"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { ServerConnection, serverName } from "@/context/server"
import { useTabs } from "@/context/tabs"
import { pathKey } from "@/utils/path-key"
import { sessionHref } from "@/utils/session-route"
import type { ChapterPageProps } from "../chapter-route"
import MaestroEntry from "../maestro-entry"

export default function Maestro(props: ChapterPageProps) {
  const global = useGlobal()
  const language = useLanguage()
  const layout = useLayout()
  const command = useCommand()
  const tabs = useTabs()
  const navigate = useNavigate()
  const [search] = useSearchParams<{ draft?: string }>()
  const [state, setState] = createStore({ query: "", active: true })
  const server = ServerConnection.key(props.server)
  const ctx = global.ensureServerCtx(props.server)
  onCleanup(() => setState("active", false))
  const draft = createMemo(() =>
    tabs.store.find(
      (tab) =>
        tab.type === "draft" &&
        tab.draftID === search.draft &&
        tab.server === server &&
        (!props.directory || pathKey(tab.directory) === pathKey(props.directory)),
    ),
  )
  const sessions = createServerSessionEntries({
    server,
    opened: ctx.projects.list,
    stored: () => ctx.sync.data.project,
    load: (query, signal) =>
      ctx.sdk.api.session.list(
        {
          search: query || undefined,
          directory: props.directory || undefined,
          limit: 50,
        },
        { signal },
      ),
    untitled: () => language.t("orchestra.governance.session.untitled"),
    category: () => language.t("command.category.session"),
    includeRecent: true,
  })
  const [entries, actions] = createResource(() => state.query, sessions, { initialValue: [] as CommandPaletteEntry[] })
  const current = () => state.active && global.servers.list().some((item) => ServerConnection.key(item) === server)
  const open = (entry: CommandPaletteEntry) => {
    if (!current() || entries.error || entry.server !== server || !entry.sessionID) return
    if (!entries().some((item) => item.id === entry.id)) return
    const directory = entry.project?.worktree ?? entry.directory
    if (directory) {
      ctx.projects.open(directory)
      ctx.projects.touch(directory)
    }
    tabs.select(tabs.addSessionTab({ server, sessionId: entry.sessionID }))
    navigate(sessionHref(server, entry.sessionID) + "?view=maestro", { replace: true })
  }
  const resume = () => {
    const target = draft()
    if (!current() || !target || target.type !== "draft") return
    tabs.select(target)
    requestAnimationFrame(() => {
      const route = layout.route()
      if (route.type === "draft" && route.draftID === target.draftID) command.trigger("input.focus")
    })
  }

  return (
    <MaestroEntry
      scope={props.directory ? getFilename(props.directory) : serverName(props.server)}
      query={state.query}
      entries={entries.error ? [] : entries()}
      loading={entries.loading}
      failed={!!entries.error}
      onQuery={(query) => setState("query", query)}
      onRetry={() => actions.refetch()}
      onSelect={open}
      onChat={() => current() && command.trigger("maestro.start")}
      onDraft={draft() ? resume : undefined}
      onAgents={() => {
        if (!current()) return
        layout.home.setSelection({ server, directory: props.directory || undefined })
        navigate("/orchestra/agents")
      }}
    />
  )
}
