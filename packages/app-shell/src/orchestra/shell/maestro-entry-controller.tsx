import { useNavigate } from "@solidjs/router"
import { onCleanup } from "solid-js"
import { useDirectoryPicker } from "@/components/directory-picker"
import { useCommand } from "@/context/command"
import { useGlobal } from "@/context/global"
import { type HomeProjectSelection, useLayout } from "@/context/layout"
import { useLanguage } from "@/context/language"
import { ServerConnection } from "@/context/server"
import { useTabs } from "@/context/tabs"
import type { HomeController } from "@/pages/home/home-controller"
import { errorMessage, homeProjectDirectories, profileProject } from "@/pages/layout/helpers"
import { showToast } from "@/utils/toast"

/** Navigation belongs to the shell; conversation data stays in its existing session owner. */
export function createMaestroEntryController(input: {
  target: () => HomeProjectSelection
  connection: () => ServerConnection.Any | undefined
  home: HomeController
}) {
  const command = useCommand()
  const global = useGlobal()
  const layout = useLayout()
  const language = useLanguage()
  const navigate = useNavigate()
  const pickDirectory = useDirectoryPicker()
  const tabs = useTabs()
  const requests = { current: 0, disposed: false }
  onCleanup(() => (requests.disposed = true))

  function owner() {
    const request = ++requests.current
    const route = layout.route()
    const target = input.target()
    const conn = input.connection()
    const server = conn && ServerConnection.key(conn)
    const current = () => !requests.disposed && requests.current === request && layout.route() === route
    return {
      current,
      owns: () => {
        const next = input.connection()
        return (
          current() &&
          input.target().server === target.server &&
          input.target().directory === target.directory &&
          (next && ServerConnection.key(next)) === server
        )
      },
    }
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

  function startConversation() {
    const route = layout.route()
    if (route.type === "draft") {
      requestAnimationFrame(() => layout.route() === route && command.trigger("input.focus"))
      return
    }
    const conn = input.connection()
    if (!conn) {
      showToast({
        title: language.t("orchestra.chat.send.openProviders"),
        description: language.t("orchestra.chat.noConnection.description"),
      })
      navigate("/orchestra/providers")
      return
    }
    if (global.servers.health[ServerConnection.key(conn)]?.healthy === false) {
      showToast({
        title: language.t("orchestra.shell.chat.serverDown.title"),
        description: language.t("orchestra.shell.chat.serverDown.description"),
      })
      return
    }
    const ctx = global.ensureServerCtx(conn)
    const target = input.target().directory
    // Home can select a known directory without opening it in the repository list first.
    const directory =
      (target && (profileProject(ctx, target)?.worktree ?? target)) ??
      ctx.projects.list().find((item) => item.worktree === ctx.projects.last())?.worktree ??
      ctx.projects.list()[0]?.worktree
    if (directory) return newConversation(conn, directory)

    const owned = owner()
    pickDirectory({
      server: conn,
      title: language.t("command.project.open"),
      multiple: true,
      onSelect: (result) => {
        if (!owned.owns()) return
        const directories = homeProjectDirectories(result)
        if (!directories[0]) return
        void input.home.project.add(conn, directories)?.then(() => {
          const selected = input.target()
          if (!owned.current() || selected.server !== ServerConnection.key(conn)) return
          if (selected.directory === directories[0]) newConversation(conn, directories[0])
        })
      },
    })
  }

  return {
    start: startConversation,
    open: () => {
      const route = layout.route()
      if (
        route.type === "session" &&
        command.options.some((option) => option.id === "maestro.governance" && !option.disabled)
      )
        return command.trigger("maestro.governance")
      layout.home.setSelection(input.target())
      const query = route.type === "draft" ? "?" + new URLSearchParams({ draft: route.draftID }) : ""
      navigate("/orchestra/maestro" + query)
    },
  }
}
