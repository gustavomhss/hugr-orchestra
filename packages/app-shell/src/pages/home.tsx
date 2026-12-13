import { useDialog } from "@orchestra/ui/context/dialog"
import { createMediaQuery } from "@solid-primitives/media"
import { createEffect, onCleanup, Show, startTransition } from "solid-js"
import { useCommand } from "@/context/command"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { usePlatform } from "@/context/platform"
import { ServerConnection } from "@/context/server"
import { useTabs } from "@/context/tabs"
import { prefetchAtlasGenesis, retainAtlasGenesisProject } from "@/orchestra/chapters/atlas/genesis-read"
import { OrchestraHome } from "@/orchestra/chapters/kpis-home"
import { createHomeController } from "./home/home-controller"
import { createHomeProjectsController } from "./home/home-projects-controller"
import { HomeProjects } from "./home/home-projects"
import { HomeUtilityNav } from "./home/home-projects-view"

export function NewHome() {
  const desktop = createMediaQuery("(min-width: 768px)")
  const home = createHomeController()
  // Also registers the settings command the sidebar's Settings entry triggers.
  const projects = createHomeProjectsController(home)
  const command = useCommand()
  const dialog = useDialog()
  const language = useLanguage()
  const layout = useLayout()
  const platform = usePlatform()
  const tabs = useTabs()
  createEffect(() => {
    if (platform.platform !== "desktop" || !layout.ready()) return
    const server = home.server.focusedContext()?.sdk
    const directory = server && ServerConnection.key(server.server) === home.selection.value().server
      ? home.project.selected()?.worktree
      : undefined
    retainAtlasGenesisProject(server, directory)
    if (!directory || !server || !ServerConnection.builtin(server.server) || !server.isReady()) return
    const abort = new AbortController()
    const prefetch = { idle: 0, pending: false }
    const schedule = () => {
      if (prefetch.idle || prefetch.pending) return
      prefetch.idle = window.requestIdleCallback(() => {
        prefetch.idle = 0
        if (document.visibilityState !== "visible") return
        prefetch.pending = true
        void prefetchAtlasGenesis(server, directory, abort.signal).catch(() => {
          // Home does not use the result. Atlas reports verification failures when opened.
        }).finally(() => {
          prefetch.pending = false
        })
      }, { timeout: 500 })
    }
    schedule()
    window.addEventListener("focus", schedule)
    onCleanup(() => {
      window.removeEventListener("focus", schedule)
      window.cancelIdleCallback(prefetch.idle)
      abort.abort()
    })
  })
  command.register("home.palette", () => [
    {
      id: "command.palette",
      title: language.t("command.palette"),
      hidden: true,
      onSelect: async () => {
        const conn = home.server.focused()
        const ctx = home.server.focusedContext()
        if (!conn || !ctx) return
        const { DialogHomeCommandPaletteV2 } = await import("@/components/dialog-command-palette-v2")
        void dialog.show(() => (
          <DialogHomeCommandPaletteV2
            server={conn}
            onSelectSession={(entry) => {
              if (!entry.sessionID || !entry.directory || !entry.server) return
              const sessionID = entry.sessionID
              const server = entry.server
              const directory = entry.project?.worktree ?? entry.directory
              ctx.projects.open(directory)
              ctx.projects.touch(directory)
              void startTransition(() => {
                const tab = tabs.addSessionTab({ server, sessionId: sessionID })
                tabs.select(tab)
              })
            }}
          />
        ))
      },
    },
  ])
  return (
    <div
      data-component="orchestra-home"
      class={`
        m-2 flex min-h-0 flex-1 flex-col self-stretch overflow-hidden rounded-[10px]
        bg-v2-background-bg-base shadow-[var(--v2-elevation-raised)]
      `}
    >
      <Show when={desktop()} fallback={<NarrowHome home={home} projects={projects} />}>
        <OrchestraHome home={home} />
      </Show>
    </div>
  )
}

// Narrow windows have no Orchestra sidebar, so Home keeps the project list above the dashboard.
function NarrowHome(props: {
  home: ReturnType<typeof createHomeController>
  projects: ReturnType<typeof createHomeProjectsController>
}) {
  return (
    <div data-slot="orchestra-home-narrow" class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-3">
      <div class="shrink-0">
        <HomeProjects projects={props.projects} />
      </div>
      <div class="shrink-0">
        <OrchestraHome home={props.home} />
      </div>
      <HomeUtilityNav class="flex shrink-0 pb-3" language={props.projects.copy.language} />
    </div>
  )
}
