import { useDirectoryPicker } from "@/components/directory-picker"
import { useLanguage } from "@/context/language"
import type { ServerSDK } from "@/context/server-sdk"
import type { ServerConnection } from "@/context/server"
import type { HomeController } from "@/pages/home/home-controller"
import { homeProjectDirectories } from "@/pages/layout/helpers"
import { CLAUDE_MODE_PATH } from "@/orchestra/claude-mode-entry"
import { pathKey } from "@/utils/path-key"
import { showToast } from "@/utils/toast"
import { makeModelExecutionQuery } from "@orchestra/client"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { useNavigate } from "@solidjs/router"
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js"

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
        (error: unknown) => {
          console.error(error)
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

// An empty reporting period can also belong to a returning project. Keep both routes available,
// and let the server assess Maestro in this project before emphasizing a next step.
export function HomeSessionStart(props: {
  sdk: ServerSDK
  directory: string
  openProviders: () => void
  newSession: () => void
}) {
  const language = useLanguage()
  const message = {
    checking: "orchestra.agents.models.loading",
    ready: "orchestra.home.sessionsHint",
    setup: "orchestra.agents.models.empty",
    error: "orchestra.agents.models.error",
  } as const
  const [status, setStatus] = createSignal<keyof typeof message>("checking")
  const query = makeModelExecutionQuery({
    execute: (request, options) => props.sdk.orchestra.models.execution(request, options)
      .then((result) => {
        if (pathKey(result.location.directory) !== pathKey(props.directory) || result.location.workspaceID !== undefined)
          throw new Error("Unexpected model assessment location")
        return result
      })
      .catch((error: unknown) => {
        if (!options.signal.aborted) console.error(error)
        throw error
      }),
    changed: (state) => {
      if (state.status === "error") return setStatus("error")
      if (state.status !== "ready") return setStatus("checking")
      setStatus(state.response.data.models.some((entry) => entry.status === "ready") ? "ready" : "setup")
    },
  })
  const check = () => {
    void query.load(props.sdk, {
      location: { directory: props.directory },
      context: { type: "draft", agentID: "maestro" },
    })
  }
  createEffect(on(() => props.sdk.connectionEpoch?.(), check))
  onCleanup(props.sdk.onModelExecutionChange(props.directory, check))
  onCleanup(() => query.dispose())

  return (
    <div class="home-block home-start-session" data-component="home-start" data-step="session">
      <div role="status">{language.t(message[status()])}</div>
      <div class="home-start-actions">
        <Show when={status() === "error"}>
          <button type="button" class="mx-btn" onClick={check}>{language.t("orchestra.home.retry")}</button>
        </Show>
        <button type="button" class="mx-btn" classList={{ primary: status() === "setup" }} onClick={props.openProviders}>
          {language.t("orchestra.home.start.providers")}
        </button>
        <button type="button" class="mx-btn" classList={{ primary: status() === "ready" }} onClick={props.newSession}>
          {language.t("orchestra.home.startSession")}
        </button>
      </div>
    </div>
  )
}
