import { DropdownMenu } from "@kobalte/core/dropdown-menu"
import { useDialog } from "@orchestra/ui/context/dialog"
import { Icon } from "@orchestra/ui/v2/icon"
import { ProjectAvatar } from "@orchestra/ui/v2/project-avatar-v2"
import { useNavigate } from "@solidjs/router"
import { skipToken, useQuery } from "@tanstack/solid-query"
import { createEffect, createMemo, For, lazy, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useDirectoryPicker } from "@/components/directory-picker"
import { useCommand } from "@/context/command"
import { useGlobal } from "@/context/global"
import { directoryKey } from "@/context/global-sync/utils"
import { getProjectAvatarVariant, type LocalProject, useLayout } from "@/context/layout"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { ServerConnection, serverName, useServer } from "@/context/server"
import { tabKey, type SessionTab, type Tab, useTabs } from "@/context/tabs"
import { HugrBrand } from "@/orchestra/brand"
import { chapterPages } from "@/orchestra/chapter-route"
import { FlightNavChip } from "@/orchestra/chapters/flight-engineer/entry"
import { createAdvancedNavigation } from "@/orchestra/compact-navigation"
import { advancedNavigation, navigation, primaryNavigation, settingsNavigation, showWip } from "@/orchestra/navigation"
import { OrchestraNavigationToggle } from "@/orchestra/navigation-toggle"
import { OrchestraNavigationTooltip } from "@/orchestra/navigation-tooltip"
import { useAwaitingRuns } from "@/orchestra/relay/source"
import { createHomeController } from "@/pages/home/home-controller"
import {
  displayName,
  errorMessage,
  getProjectAvatarSource,
  homeProjectDirectories,
  profileProject,
  projectForSession,
} from "@/pages/layout/helpers"
import { fileManagerApp } from "@/utils/file-manager"
import { createMenuDismissController } from "@/utils/menu-dismiss-controller"
import { pathKey } from "@/utils/path-key"
import { isLocalSessionNotFoundError, isSessionNotFoundError } from "@/utils/server-errors"
import { showToast } from "@/utils/toast"

const MaestroEntry = lazy(() => import("./maestro-entry"))

// Navigation marks copied from the approved Orchestra reference.
const icons = {
  home: '<path d="M2.8 6.6 8 2.6l5.2 4v6a1 1 0 0 1-1 1h-2.7v-3.8H6.5v3.8H3.8a1 1 0 0 1-1-1z"/>',
  chat: '<path d="M2.6 3.6h10.8v6.9H6.9l-3.1 2.3v-2.3H2.6z"/>',
  inbox: '<path d="m2 9 2-6h8l2 6v4H2V9Z"/><path d="M2 9h3l1.2 2h3.6L11 9h3"/>',
  // Projects board: three columns of cards.
  board:
    '<rect x="2" y="2.6" width="3.2" height="10.8" rx="1"/><rect x="6.4" y="2.6" width="3.2" height="7.4" rx="1"/><rect x="10.8" y="2.6" width="3.2" height="4.6" rx="1"/>',
  agents:
    '<circle cx="5.4" cy="4.6" r="2.1"/><circle cx="11.4" cy="5" r="1.7"/><path d="M1.6 13.2c.3-2.2 1.9-3.4 3.8-3.4s3.5 1.2 3.8 3.4M9.9 9.9c2.2-.3 3.9 1 4.3 3.3"/>',
  // Official design icon (design/icons/maestro.svg) drawn on a 20-unit grid.
  // Relay workflows: three linked steps (the approved Relay mock's mark).
  workflows:
    '<rect x="1.8" y="2.6" width="4" height="4" rx="1"/><rect x="10.2" y="2.6" width="4" height="4" rx="1"/><rect x="6" y="9.6" width="4" height="4" rx="1"/><path d="M5.8 4.6h4.4M12.2 6.6v1.6a1.2 1.2 0 0 1-1.2 1.2H10"/>',
  atlas:
    '<circle cx="8" cy="8" r="6.2"/><path d="M1.8 8h12.4M8 1.8c2 2 2.6 4 2.6 6.2S10 12.2 8 14.2M8 1.8C6 3.8 5.4 5.8 5.4 8S6 12.2 8 14.2"/>',
  "rag-studio": '<path d="M3 2.2h7l3 3V14H3z"/><path d="M10 2.2v3h3M5 8h6M5 10.5h4"/>',
  activity: '<path d="M1.2 8h2.2l1.4-3.2 2.2 6.4L8.4 8H14.8"/>',
  maestro:
    '<g transform="scale(.8)" stroke-width="1.75"><path d="M13.332 8.7487C11.4911 8.7487 9.9987 7.25631 9.9987 5.41536M6.66536 11.2487C8.50631 11.2487 9.9987 12.7411 9.9987 14.582M9.9987 2.78209L9.9987 17.0658M16.004 15.0475C17.1255 14.5876 17.9154 13.4849 17.9154 12.1978C17.9154 11.3363 17.5615 10.5575 16.9913 9.9987C17.5615 9.43991 17.9154 8.66108 17.9154 7.79962C17.9154 6.21199 16.7136 4.90504 15.1702 4.73878C14.7858 3.21216 13.4039 2.08203 11.758 2.08203C11.1171 2.08203 10.5162 2.25337 9.9987 2.55275C9.48117 2.25337 8.88032 2.08203 8.23944 2.08203C6.59353 2.08203 5.21157 3.21216 4.82722 4.73878C3.28377 4.90504 2.08203 6.21199 2.08203 7.79962C2.08203 8.66108 2.43585 9.43991 3.00609 9.9987C2.43585 10.5575 2.08203 11.3363 2.08203 12.1978C2.08203 13.4849 2.87191 14.5876 3.99339 15.0475C4.46688 16.7033 5.9917 17.9154 7.79962 17.9154C8.61335 17.9154 9.36972 17.6698 9.9987 17.2488C10.6277 17.6698 11.384 17.9154 12.1978 17.9154C14.0057 17.9154 15.5305 16.7033 16.004 15.0475Z"/></g>',
  // Flight Engineer: a microphone.
  "flight-engineer":
    '<rect x="5.6" y="1.8" width="4.8" height="7.4" rx="2.4"/><path d="M3.4 7.6a4.6 4.6 0 0 0 9.2 0M8 12.2v2"/>',
  mcp: '<path d="M5 2v3M11 2v3M3 5h10v3a5 5 0 0 1-10 0V5ZM8 13v2"/>',
  skills: '<path d="m8 1 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z"/>',
  integrations: '<path d="M6 5H4a3 3 0 0 0 0 6h2M10 5h2a3 3 0 0 1 0 6h-2M5 8h6"/>',
  plugins: '<path d="M2 3h4a2 2 0 1 1 4 0h4v4a2 2 0 1 0 0 4v3h-4a2 2 0 1 0-4 0H2V3Z"/>',
  hooks: '<path d="M4 2v7a4 4 0 0 0 8 0V7M9 9l3-3 3 3"/><circle cx="4" cy="2" r="1"/>',
  lean: '<path d="M13.5 2.5c0 6-2 10-6 10a4 4 0 0 1-4-4c0-4 4-6 10-6ZM2.5 13.5l7-7"/>',
  cicd: '<circle cx="3" cy="8" r="2"/><circle cx="13" cy="4" r="2"/><circle cx="13" cy="12" r="2"/><path d="M5 8h3V4h3M8 8v4h3"/>',
  schedule: '<circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 2"/>',
  env: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="m5 6 2 2-2 2M9 10h2"/>',
  dock: '<path d="M2.6 3.4h10.8v7.4H2.6zM2.6 5.8h10.8M5 12.6h6"/>',
  search: '<circle cx="7.1" cy="7.1" r="4.2"/><path d="m10.3 10.3 2.6 2.6"/>',
  workspaces: '<path d="M2.6 4.2h4.2l1.3 1.6h5.3v6.4H2.6z"/>',
  // The Extensions group: three dots on the compact rail, and a chevron that points the way the group will move.
  advanced: '<circle cx="3.2" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.8" cy="8" r="1.3"/>',
  chevronDown: '<path d="m4 6 4 4 4-4"/>',
  chevronUp: '<path d="m4 10 4-4 4 4"/>',
  // A gear (Lucide's settings, ISC) drawn on a 24-unit grid; rays around a circle read as a sun.
  settings:
    '<g transform="scale(.6667)" stroke-width="2.1"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g>',
}

export function OrchestraSidebar(props: {
  compact: boolean
  constrained: boolean
  onToggle: () => void
  onNavigate?: () => void
}) {
  const layout = useLayout()
  const global = useGlobal()
  const server = useServer()
  const tabs = useTabs()
  const language = useLanguage()
  const command = useCommand()
  const navigate = useNavigate()
  const dialog = useDialog()
  const pickDirectory = useDirectoryPicker()
  const platform = usePlatform()
  const home = createHomeController()
  const advanced = createAdvancedNavigation(platform)
  const [state, setState] = createStore({ profileOpen: false })
  let menuRef: HTMLDivElement | undefined
  const dismiss = createMenuDismissController(() => menuRef)
  const requests = { profile: 0, disposed: false }
  onCleanup(() => {
    requests.disposed = true
  })
  const groups = createMemo(() =>
    global.servers.list().map((conn) => ({
      conn,
      key: ServerConnection.key(conn),
      projects: global.ensureServerCtx(conn).projects.list,
    })),
  )
  const profile = createMemo(() => {
    const route = layout.route()
    const target = (() => {
      if (route.type === "home" || route.type === "chapter") return layout.home.selection()
      if (route.type === "dir-new-sesssion") return { server: route.server ?? server.key, directory: route.dir }
      if (route.type === "draft") {
        const draft = tabs.store.find((tab) => tab.type === "draft" && tab.draftID === route.draftID)
        if (draft?.type === "draft") return { server: draft.server, directory: draft.directory }
        return layout.home.selection()
      }
      const key = route.server ?? server.key
      const conn = global.servers.list().find((item) => ServerConnection.key(item) === key)
      const session = conn ? global.ensureServerCtx(conn).sync.session.peek(route.sessionId) : undefined
      return {
        server: key,
        directory:
          session?.directory ??
          tabs.info[tabKey({ type: "session", server: key, sessionId: route.sessionId })]?.directory,
      }
    })()
    const group = groups().find((item) => item.key === target.server)
    const ctx = group ? global.ensureServerCtx(group.conn) : undefined
    const session = route.type === "session" ? ctx?.sync.session.peek(route.sessionId) : undefined
    // A draft in a V2 copy stays on its repository profile, so chapters opened from it get the repository root.
    return {
      ...target,
      conn: group?.conn,
      project:
        (session ? projectForSession(session, group?.projects() ?? []) : undefined) ??
        (ctx && target.directory ? profileProject(ctx, target.directory) : undefined),
    }
  })
  // Actions opens the selected directory through its own API and never bootstraps it, so a directory that is not an
  // opened project is named by its folder rather than asking to choose a project that is already selected.
  const profileName = () => {
    const target = profile()
    const route = layout.route()
    if (target.project) return displayName(target.project)
    if (target.directory && route.type === "chapter" && ["actions", "cicd"].includes(route.chapter))
      return displayName({ worktree: target.directory })
  }
  const selected = createMemo(() => {
    const target = profile()
    return target.conn && target.project ? { conn: target.conn, project: target.project } : undefined
  })

  // The profile card only reads: passive reads must not initialize (bootstrap) the selected directory.
  // The agent list shares the bootstrap's query cache.
  const agents = useQuery(() => {
    const target = profile()
    if (!target.conn || !target.project || !target.directory)
      return { queryKey: ["orchestra-profile-agents"], queryFn: skipToken }
    return global.ensureServerCtx(target.conn).sync.queryOptions.agents(directoryKey(target.directory))
  })
  // A server that cannot answer the branch read leaves it off the card.
  const branch = useQuery(() => {
    const target = profile()
    const conn = target.conn
    const directory = target.directory
    return {
      queryKey: ["orchestra-profile-branch", target.server, directory],
      queryFn:
        conn && target.project && directory
          ? async () => {
              const sdk = global.ensureServerCtx(conn).sdk
              return (await sdk.orchestra.vcs.get({ location: { directory } })).data.branch ?? null
            }
          : skipToken,
      retry: false,
    }
  })
  // Runs waiting for a human in this profile; the server reports none when it has no Relay routes.
  const awaiting = useAwaitingRuns(() => {
    const target = profile()
    const directory = target.project?.worktree ?? target.directory
    return target.conn && directory ? { server: target.conn, directory } : undefined
  })
  const meta = () => {
    const count = agents.data?.filter((agent) => !agent.hidden).length
    return [
      count === undefined
        ? undefined
        : language.t(count === 1 ? "orchestra.shell.profile.agents.one" : "orchestra.shell.profile.agents.other", {
            count,
          }),
      branch.data,
    ]
      .filter(Boolean)
      .join(" · ")
  }

  async function projectTab(conn: ServerConnection.Any, project: LocalProject) {
    const key = ServerConnection.key(conn)
    const ctx = global.ensureServerCtx(conn)
    const directories = new Set([project.worktree, ...(project.sandboxes ?? [])].map(pathKey))
    const matches = (tab: Tab) => {
      if (tab.server !== key) return false
      if (tab.type === "draft") return directories.has(pathKey(tab.directory))
      const session = ctx.sync.session.peek(tab.sessionId)
      if (session) return !!projectForSession(session, [project])
      const directory = tabs.info[tabKey(tab)]?.directory
      return !!directory && directories.has(pathKey(directory))
    }
    // A remembered session tab can outlive its session (deleted, or from a server that was reset). Chat must
    // not open it: drop the tab and fall through to the next match or a fresh draft.
    const current = await openable(tabs.store.find(matches))
    if (current) return current
    // Restored tabs may not have directory metadata yet. Join the sync store's
    // existing info request before deciding that this repository needs a draft.
    await Promise.all(
      tabs.store
        .filter(
          (tab): tab is SessionTab =>
            tab.type === "session" &&
            tab.server === key &&
            !ctx.sync.session.peek(tab.sessionId) &&
            !tabs.info[tabKey(tab)]?.directory,
        )
        .map((tab) =>
          ctx.sync.session.resolve(tab.sessionId).catch((cause: unknown) => {
            if (isLocalSessionNotFoundError(cause, tab.sessionId) || isSessionNotFoundError(cause, tab.sessionId))
              return
            throw cause
          }),
        ),
    )
    return openable(tabs.store.find(matches))

    async function openable(tab: Tab | undefined): Promise<Tab | undefined> {
      if (!tab || tab.type !== "session" || ctx.sync.session.peek(tab.sessionId)) return tab
      const found = await ctx.sync.session.resolve(tab.sessionId).then(
        () => true,
        (cause: unknown) => {
          if (isLocalSessionNotFoundError(cause, tab.sessionId) || isSessionNotFoundError(cause, tab.sessionId))
            return false
          throw cause
        },
      )
      if (found) return matches(tab) ? tab : openable(tabs.store.find((item) => item !== tab && matches(item)))
      tabs.removeSessionTab({ server: tab.server, sessionId: tab.sessionId })
      return openable(tabs.store.find(matches))
    }
  }

  async function selectProject(conn: ServerConnection.Any, project: LocalProject, draft = false) {
    if (global.servers.health[ServerConnection.key(conn)]?.healthy === false) return
    const current = ++requests.profile
    const route = layout.route()
    const ctx = global.ensureServerCtx(conn)
    layout.home.setSelection({ server: ServerConnection.key(conn), directory: project.worktree })
    ctx.projects.open(project.worktree)
    // The menu is already closed by whoever called this; closing it here would shut one reopened in the meantime.
    ctx.projects.touch(project.worktree)
    const result = await projectTab(conn, project).then(
      (tab) => ({ tab }),
      (cause: unknown) => ({ cause }),
    )
    if (requests.disposed || requests.profile !== current || layout.route() !== route) return
    if ("cause" in result) {
      if (global.servers.health[ServerConnection.key(conn)]?.healthy === false) return showServerUnavailable()
      showToast({
        title: language.t("common.requestFailed"),
        description: errorMessage(result.cause, language.t("common.requestFailed")),
      })
      return
    }
    if (result.tab) {
      tabs.select(result.tab)
      return
    }
    if ((route.type === "home" || route.type === "chapter") && !draft) return
    home.project.openProjectNewSession(conn, project.worktree)
  }

  function chooseProject(conn: ServerConnection.Any, destination: "project" | "chat" | "new" = "project") {
    if (global.servers.health[ServerConnection.key(conn)]?.healthy === false) return
    const current = ++requests.profile
    const route = layout.route()
    const target = profile()
    setState("profileOpen", false)
    pickDirectory({
      server: conn,
      title: language.t("command.project.open"),
      multiple: true,
      onSelect: (result) => {
        if (requests.disposed || requests.profile !== current || layout.route() !== route) return
        if (profile().server !== target.server || profile().directory !== target.directory) return
        const directories = homeProjectDirectories(result)
        if (!directories[0]) return
        // Select after the add settles: navigating while its git question is open would close it as a silent skip.
        void home.project.add(conn, directories)?.then(() => {
          const project = global
            .ensureServerCtx(conn)
            .projects.list()
            .find((item) => item.worktree === directories[0])
          if (requests.disposed || requests.profile !== current || layout.route() !== route) return
          if (project) {
            if (destination === "new") return newConversation(conn, project.worktree)
            selectProject(conn, project, destination === "chat")
          }
        })
      },
    })
  }

  function openChapter(id: string, view = "") {
    // Chapter pages read the Home selection; carry the profile the user is looking at.
    const target = profile()
    const directory = target.project?.worktree ?? target.directory
    if (directory) layout.home.setSelection({ server: target.server, directory })
    navigate(`/orchestra/${id}${view}`)
  }

  // Hovering or focusing a row fetches its lazy chapter chunk, so opening it does not wait for the download.
  function preload(id: string) {
    void chapterPages[id]?.preload?.()?.catch(() => undefined)
  }

  function current(id: string) {
    const route = layout.route()
    if (route.type === "chapter") return route.chapter === id
    if (id === "home") return route.type === "home"
    if (id === "chat") return route.type === "session" || route.type === "draft"
    return false
  }

  // A route inside the group keeps it open, whatever the saved preference says.
  const advancedActive = () => advancedNavigation.some((item) => current(item.id))

  function showServerUnavailable() {
    showToast({
      title: language.t("orchestra.shell.chat.serverDown.title"),
      description: language.t("orchestra.shell.chat.serverDown.description"),
    })
  }

  function newConversation(conn: ServerConnection.Any, directory: string) {
    const ctx = global.ensureServerCtx(conn)
    ctx.projects.open(directory)
    ctx.projects.touch(directory)
    void tabs.newDraft({ server: ServerConnection.key(conn), directory }).catch((error) => {
      console.error("Could not start a Maestro conversation", error)
      showToast({
        variant: "error",
        title: language.t("common.requestFailed"),
        description: errorMessage(error, language.t("common.requestFailed")),
      })
    })
  }

  function openChat(createNew = false) {
    const route = layout.route()
    if (route.type === "draft" || (route.type === "session" && !createNew)) return
    const conn = profile().conn ?? home.server.focused()
    if (!conn) {
      showToast({
        title: language.t("orchestra.chat.send.openProviders"),
        description: language.t("orchestra.chat.noConnection.description"),
      })
      navigate("/orchestra/providers")
      return
    }
    if (global.servers.health[ServerConnection.key(conn)]?.healthy === false) return showServerUnavailable()
    const ctx = global.ensureServerCtx(conn)
    const project =
      profile().project ??
      ctx.projects.list().find((item) => item.worktree === ctx.projects.last()) ??
      ctx.projects.list()[0]
    if (project) {
      if (createNew) return newConversation(conn, project.worktree)
      selectProject(conn, project, true)
      return
    }
    chooseProject(conn, createNew ? "new" : "chat")
  }

  function openMaestro() {
    // Governance belongs to the open session; the session page registers its command.
    if (
      layout.route().type === "session" &&
      command.options.some((option) => option.id === "maestro.governance" && !option.disabled)
    )
      return command.trigger("maestro.governance")
    const route = layout.route()
    const target = profile()
    const conn = target.conn ?? home.server.focused()
    void dialog.showOwned((dispose) => {
      createEffect(() => {
        if (layout.route() !== route || profile().server !== target.server || profile().directory !== target.directory)
          dispose()
      })
      return (
        <MaestroEntry
          draft={route.type === "draft"}
          onConversations={
            conn
              ? () => {
                  dispose()
                  void openMaestroConversations(conn).catch((error) => {
                    console.error("Failed to open Maestro conversation search", error)
                    showToast({
                      variant: "error",
                      title: language.t("orchestra.governance.entry.choose.failed"),
                      description: errorMessage(error, language.t("common.requestFailed")),
                    })
                  })
                }
              : undefined
          }
          onChat={() => {
            dispose()
            openChat(true)
            if (layout.route().type === "draft") requestAnimationFrame(() => command.trigger("input.focus"))
          }}
          onAgents={() => {
            dispose()
            openChapter("agents")
          }}
        />
      )
    })
  }

  async function openMaestroConversations(conn: ServerConnection.Any) {
    const current = ++requests.profile
    const route = layout.route()
    const target = profile()
    const owned = () =>
      !requests.disposed &&
      requests.profile === current &&
      layout.route() === route &&
      profile().server === target.server &&
      profile().directory === target.directory
    const { DialogHomeCommandPaletteV2 } = await import("@/components/dialog-command-palette-v2")
    if (!owned()) return
    const ctx = global.ensureServerCtx(conn)
    void dialog.showOwned((dispose) => (
      <DialogHomeCommandPaletteV2
        server={conn}
        sessionsOnly
        owner={{ current: owned, dispose }}
        placeholder={language.t("orchestra.governance.entry.search")}
        onSelectSession={(entry) => {
          if (!owned()) return
          if (!entry.sessionID || !entry.server) return
          const directory = entry.project?.worktree ?? entry.directory
          if (directory) {
            ctx.projects.open(directory)
            ctx.projects.touch(directory)
          }
          tabs.select(tabs.addSessionTab({ server: entry.server, sessionId: entry.sessionID }))
        }}
      />
    ))
  }

  function afterProfileClose(action: () => void) {
    dismiss.preventTriggerRestore()
    setState("profileOpen", false)
    dismiss.afterClose(() => {
      if (requests.disposed) return
      action()
    })
  }

  const advancedOpen = () => advanced.open() || advancedActive()

  // One navigation row. Expanded, a WIP row's tooltip carries the mark's meaning; the compact rail keeps names.
  function row(item: (typeof navigation)[number]) {
    return (
      <OrchestraNavigationTooltip
        enabled={props.compact || showWip(item.id)}
        value={
          !props.compact && showWip(item.id) ? language.t("orchestra.shell.wip.description") : language.t(item.label)
        }
      >
        {(Trigger) => (
          <Trigger
            type="button"
            class="orchestra-nav-button"
            aria-label={language.t(item.label)}
            aria-description={showWip(item.id) ? language.t("orchestra.shell.wip.description") : undefined}
            disabled={
              (item.id === "search" && !command.options.some((option) => option.id === "command.palette")) ||
              (item.id === "chat" && (!layout.ready() || !tabs.ready()))
            }
            aria-current={current(item.id) ? "page" : undefined}
            onPointerEnter={() => preload(item.id)}
            onFocus={() => preload(item.id)}
            onClick={() => {
              props.onNavigate?.()
              if (item.id === "home") return navigate("/")
              if (item.id === "chat") return openChat()
              if (item.id === "maestro") return openMaestro()
              if (item.id === "search") return command.show()
              if (chapterPages[item.id]) return openChapter(item.id)
            }}
          >
            <svg class="orchestra-nav-icon" viewBox="0 0 16 16" aria-hidden="true" innerHTML={icons[item.id]} />
            <span class="orchestra-nav-label">{language.t(item.label)}</span>
            <Show when={item.id === "search"}>
              <kbd>{command.keybind("command.palette")}</kbd>
            </Show>
            <Show when={item.id === "flight-engineer"}>
              <FlightNavChip />
            </Show>
            <Show when={item.id === "workflows" && awaiting() > 0}>
              <span
                class="orchestra-attention-chip"
                data-slot="orchestra-nav-attention"
                title={language.t("orchestra.nav.workflows.awaiting", { count: awaiting() })}
              >
                <span aria-hidden="true">{awaiting()}</span>
                <span class="orchestra-sr-only">
                  {language.t("orchestra.nav.workflows.awaiting", { count: awaiting() })}
                </span>
              </span>
            </Show>
            <Show when={showWip(item.id)}>
              <span class="orchestra-wip-chip" data-slot="orchestra-nav-wip">
                <span aria-hidden="true">{language.t("orchestra.shell.wip.chip")}</span>
              </span>
            </Show>
          </Trigger>
        )}
      </OrchestraNavigationTooltip>
    )
  }

  return (
    <aside data-component="orchestra-sidebar" class="orchestra-sidebar" aria-label={language.t("home.projects")}>
      <HugrBrand compact={props.compact} />
      <OrchestraNavigationToggle
        compact={props.compact}
        constrained={props.constrained}
        iconOnly
        onToggle={props.onToggle}
      />
      <div class="orchestra-navigation">
        <nav id="orchestra-navigation" class="orchestra-nav">
          <For each={primaryNavigation}>{row}</For>
          <div class="orchestra-nav-rule" />
          <OrchestraNavigationTooltip enabled={props.compact} value={language.t("orchestra.shell.nav.advanced")}>
            {(Trigger) => (
              <Trigger
                type="button"
                class="orchestra-nav-button orchestra-nav-group"
                aria-label={language.t("orchestra.shell.nav.advanced")}
                aria-expanded={advancedOpen()}
                aria-controls="orchestra-advanced-navigation"
                aria-disabled={advancedActive() || undefined}
                onClick={() => {
                  // The group cannot close under the active route: its item is the page on screen.
                  if (!advancedActive()) advanced.toggle()
                }}
              >
                <svg class="orchestra-nav-icon" viewBox="0 0 16 16" aria-hidden="true" innerHTML={icons.advanced} />
                <span class="orchestra-nav-label">{language.t("orchestra.shell.nav.advanced")}</span>
                <svg
                  class="orchestra-nav-icon orchestra-nav-group-chevron"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  innerHTML={advancedOpen() ? icons.chevronUp : icons.chevronDown}
                />
              </Trigger>
            )}
          </OrchestraNavigationTooltip>
          <div id="orchestra-advanced-navigation" hidden={!advancedOpen()}>
            <For each={advancedNavigation}>{row}</For>
          </div>
          <div class="orchestra-nav-rule" />
          <For each={settingsNavigation}>{row}</For>
        </nav>
      </div>
      <div class="orchestra-sidebar-foot">
        <DropdownMenu
          placement="top-start"
          gutter={8}
          modal={false}
          open={state.profileOpen}
          onOpenChange={(open) => {
            if (open) dismiss.allowTriggerRestore()
            setState("profileOpen", open)
          }}
        >
          <OrchestraNavigationTooltip enabled={props.compact} value={language.t("orchestra.profile.choose")}>
            {(Trigger) => (
              <Trigger
                as={DropdownMenu.Trigger}
                class="orchestra-profile"
                data-slot="orchestra-profile"
                aria-label={language.t("orchestra.profile.choose")}
                aria-describedby="orchestra-profile-name"
              >
                <ProjectAvatar
                  class="orchestra-profile-avatar"
                  data-unset={
                    !getProjectAvatarSource(profile().project?.icon) && !profile().project?.icon?.color ? "" : undefined
                  }
                  fallback={profileName() ?? ""}
                  src={getProjectAvatarSource(profile().project?.icon)}
                  variant={getProjectAvatarVariant(profile().project?.icon?.color)}
                  aria-hidden="true"
                />
                <span class="orchestra-profile-text">
                  <strong id="orchestra-profile-name">
                    <bdi>{profileName() ?? language.t("orchestra.profile.empty")}</bdi>
                  </strong>
                  <small dir={profile().project ? "ltr" : "auto"} title={profile().project?.worktree}>
                    {profile().project ? meta() : serverName(profile().conn)}
                  </small>
                </span>
                <span class="orchestra-profile-chevron" aria-hidden="true">
                  ⌄
                </span>
              </Trigger>
            )}
          </OrchestraNavigationTooltip>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              ref={menuRef}
              class="orchestra-profile-menu"
              data-component="orchestra-profile-picker"
              onCloseAutoFocus={dismiss.onCloseAutoFocus}
              onPointerDownOutside={dismiss.preventTriggerRestore}
              onFocusOutside={dismiss.preventTriggerRestore}
            >
              <DropdownMenu.RadioGroup
                value={profile().project ? `${profile().server}\n${profile().project!.worktree}` : ""}
              >
                {/* Server health and list refreshes rebuild the group objects; key by server so an open menu keeps its items. */}
                <For each={groups().map((group) => group.key)}>
                  {(key) => {
                    const group = groups().find((item) => item.key === key)!
                    return (
                      <DropdownMenu.Group>
                        <DropdownMenu.GroupLabel class="orchestra-profile-group">
                          <bdi>{serverName(group.conn)}</bdi>
                        </DropdownMenu.GroupLabel>
                        {/* Enrichment replaces project objects on refresh; keep keyboard targets keyed by worktree. */}
                        <For each={group.projects().map((project) => project.worktree)}>
                          {(worktree) => {
                            const project = createMemo(
                              () => group.projects().find((project) => project.worktree === worktree)!,
                            )
                            return (
                              <DropdownMenu.RadioItem
                                class="orchestra-profile-item"
                                value={`${group.key}\n${worktree}`}
                                disabled={
                                  !layout.ready() ||
                                  !tabs.ready() ||
                                  global.servers.health[group.key]?.healthy === false
                                }
                                onSelect={() => {
                                  // Only what moves focus or opens tabs waits for the menu to unmount. The profile
                                  // applies now: a chapter opened while the menu closes would otherwise mount
                                  // against the previous profile and mount again when the selection lands.
                                  layout.home.setSelection({ server: group.key, directory: worktree })
                                  afterProfileClose(() => selectProject(group.conn, project()))
                                }}
                              >
                                <DropdownMenu.ItemLabel class="orchestra-profile-item-name">
                                  <bdi>{displayName(project())}</bdi>
                                </DropdownMenu.ItemLabel>
                                <DropdownMenu.ItemIndicator>
                                  <Icon name="check" />
                                </DropdownMenu.ItemIndicator>
                              </DropdownMenu.RadioItem>
                            )
                          }}
                        </For>
                        <DropdownMenu.Item
                          class="orchestra-profile-item orchestra-profile-add"
                          disabled={
                            !layout.ready() || !tabs.ready() || global.servers.health[group.key]?.healthy === false
                          }
                          onSelect={() => afterProfileClose(() => chooseProject(group.conn))}
                        >
                          <Icon name="plus" />
                          <DropdownMenu.ItemLabel>{language.t("home.project.add")}</DropdownMenu.ItemLabel>
                        </DropdownMenu.Item>
                      </DropdownMenu.Group>
                    )
                  }}
                </For>
              </DropdownMenu.RadioGroup>
              <Show when={selected()}>
                {(item) => (
                  <>
                    <DropdownMenu.Separator class="my-1 h-px bg-v2-border-border-muted" />
                    <DropdownMenu.Item
                      class="orchestra-profile-item"
                      onSelect={() => {
                        const target = item()
                        afterProfileClose(() => home.project.edit(target.conn, target.project))
                      }}
                    >
                      <Icon name="edit" />
                      <DropdownMenu.ItemLabel>{language.t("dialog.project.edit.title")}</DropdownMenu.ItemLabel>
                    </DropdownMenu.Item>
                    <Show when={home.project.canReveal(item().conn)}>
                      <DropdownMenu.Item
                        class="orchestra-profile-item"
                        onSelect={() => {
                          const target = item()
                          afterProfileClose(() => home.project.reveal(target.conn, target.project))
                        }}
                      >
                        <Icon name="folder" />
                        <DropdownMenu.ItemLabel>
                          {language.t(
                            fileManagerApp(platform.platform === "desktop" ? (platform.os ?? "unknown") : "unknown")
                              .actionLabel,
                          )}
                        </DropdownMenu.ItemLabel>
                      </DropdownMenu.Item>
                    </Show>
                    <DropdownMenu.Item
                      class="orchestra-profile-item"
                      onSelect={() => {
                        const target = item()
                        afterProfileClose(() => home.project.close(target.conn, target.project.worktree))
                      }}
                    >
                      <Icon name="close" />
                      <DropdownMenu.ItemLabel>{language.t("orchestra.shell.project.close")}</DropdownMenu.ItemLabel>
                    </DropdownMenu.Item>
                  </>
                )}
              </Show>
              <Show when={!groups().some((group) => group.projects().length > 0)}>
                <p class="orchestra-profile-empty">{language.t("orchestra.profile.empty")}</p>
              </Show>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu>
        <p class="orchestra-sidebar-footer">{language.t("orchestra.sidebar.footer")}</p>
      </div>
    </aside>
  )
}
