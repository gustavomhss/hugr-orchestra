import { DialogConfirmChoice } from "@/components/dialog-confirm-choice"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { ServerConnection } from "@/context/server"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { useSync } from "@/context/sync"
import { useTabs } from "@/context/tabs"
import { sessionRecoveryLanguage } from "@/i18n/session-recovery"
import { formatServerError } from "@/utils/server-errors"
import { showToast } from "@/utils/toast"
import { useDialog } from "@orchestra/ui/context/dialog"
import { useMutation } from "@tanstack/solid-query"
import { batch } from "solid-js"

export function useSessionGitInitialization(sessionID: () => string | undefined) {
  const dialog = useDialog()
  const language = sessionRecoveryLanguage(useLanguage())
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const serverSync = useServerSync()
  const sync = useSync()
  const tabs = useTabs()
  const selection = () => ({
    server: serverSDK(),
    directory: sdk().directory,
    catalog: serverSync(),
    state: sync(),
    sessionID: sessionID(),
  })

  const git = useMutation(() => ({
    mutationFn: async ({ server, directory }: ReturnType<typeof selection>) => {
      const { data } = await server.orchestra.projects.initGit({ location: { directory } })
      if (!data) throw new Error(language.t("session.review.noVcs.createGit.unconfirmed"))
      return { ...data, sandboxes: [...data.sandboxes] }
    },
    onSuccess: (project, target) => {
      const list = target.catalog.data.project
      // Publish the catalog and the directory selection together so the existing tab never loses its project.
      batch(() => {
        target.state.set("project", project.id)
        const index = list.findIndex((item) => item.id === project.id)
        if (index >= 0) target.catalog.set("project", list.toSpliced(index, 1, { ...list[index], ...project }))
        if (index === -1) {
          const position = list.findIndex((item) => item.id > project.id)
          target.catalog.set("project", list.toSpliced(position === -1 ? list.length : position, 0, project))
        }
      })
      if (!target.sessionID) return
      showToast({
        variant: "success",
        persistent: true,
        title: language.t("session.review.noVcs.createGit.created"),
        description: language.t("session.review.noVcs.createGit.newSession", { directory: target.directory }),
        actions: [{
          label: language.t("command.session.new"),
          onClick: () => {
            void tabs.newDraft({ server: ServerConnection.key(target.server.server), directory: target.directory })
          },
        }],
      })
    },
    onError: (error) => {
      showToast({
        variant: "error",
        title: language.t("common.requestFailed"),
        description: formatServerError(error, language.t),
      })
    },
  }))

  return {
    pending: () => git.isPending,
    open() {
      if (git.isPending || dialog.open) return
      const target = selection()
      if (!target.sessionID) return git.mutate(target)
      void dialog.showOwned(() => (
        <DialogConfirmChoice
          title={language.t("session.review.noVcs.createGit.title")}
          description={language.t("session.review.noVcs.createGit.confirm", { directory: target.directory })}
          confirm={language.t("session.review.noVcs.createGit.action")}
          cancel={language.t("common.cancel")}
          onConfirm={() => git.mutate(target)}
        />
      ))
    },
  }
}
