import { useDirectoryPicker } from "@/components/directory-picker"
import { useLanguage } from "@/context/language"
import type { ServerConnection } from "@/context/server"
import type { HomeController } from "@/pages/home/home-controller"
import { homeProjectDirectories } from "@/pages/layout/helpers"
import { CLAUDE_MODE_PATH } from "@/orchestra/claude-mode-entry"
import { showToast } from "@/utils/toast"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { useNavigate } from "@solidjs/router"
import { Show } from "solid-js"

// First run, folder step. The person picks a folder and it is trusted before it becomes a project; nothing is
// created on their behalf.
export function HomeFolderStart(props: { home: HomeController }) {
  const language = useLanguage()
  const navigate = useNavigate()
  const pickDirectory = useDirectoryPicker()

  const trustAndAdd = async (conn: ServerConnection.Any, directory: string) => {
    const trusted = await props.home.server
      .context(conn)
      .sdk.orchestra["server.trust"].approve({ directory })
      .then(
        () => true,
        () => {
          showToast({ variant: "error", title: language.t("orchestra.home.start.trustFailed") })
          return false
        },
      )
    if (trusted) await props.home.project.add(conn, [directory])
  }

  const choose = () => {
    const conn = props.home.server.focused()
    if (!conn) return
    pickDirectory({
      server: conn,
      title: language.t("command.project.open"),
      multiple: false,
      onSelect: (result) => {
        const directory = homeProjectDirectories(result)[0]
        if (directory) void trustAndAdd(conn, directory)
      },
    })
  }

  return (
    <section data-component="home-start" data-step="folder" aria-labelledby="home-start-folder-title" class="mx-auto flex w-full min-w-0 max-w-[640px] flex-col gap-4 rounded-xl border border-v2-border-border-muted bg-v2-background-bg-layer-01 p-4 shadow-[var(--v2-elevation-raised)] sm:p-8">
      <h1 id="home-start-folder-title" class="text-2xl font-medium leading-tight [overflow-wrap:anywhere]">{language.t("orchestra.home.start.folderTitle")}</h1>
      <p class="max-w-prose text-[14px] leading-relaxed text-v2-text-text-muted [overflow-wrap:anywhere]">{language.t("orchestra.home.start.trust")}</p>
      <div class="flex flex-wrap items-center gap-3">
        <ButtonV2 variant="contrast" icon="plus" class="min-h-9 max-w-full whitespace-normal" disabled={!props.home.server.focused()} onClick={choose}>
          {language.t("orchestra.home.start.chooseFolder")}
        </ButtonV2>
        <button
          type="button"
          class="min-h-9 rounded-md px-2 text-start text-[13px] text-v2-text-text-muted hover:text-v2-text-text-base focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
          onClick={() => navigate(CLAUDE_MODE_PATH)}
        >
          {language.t("orchestra.home.start.providers")}
        </button>
      </div>
      <Show when={!props.home.server.focused()}>
        <p role="status" class="text-[13px] leading-relaxed text-v2-text-text-muted">{language.t("error.serverSDK.noServerAvailable")}</p>
      </Show>
    </section>
  )
}
