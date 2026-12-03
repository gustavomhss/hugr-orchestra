/** Share one configured updater across concurrent operations, and allow a failed load to be retried. */
export function createUpdaterBackendLoader<A>(load: () => Promise<A>, configure: (backend: A) => void) {
  let pending: Promise<A> | undefined
  return () => {
    if (pending) return pending
    pending = load().then((backend) => {
      configure(backend)
      return backend
    }).catch((error: unknown) => {
      pending = undefined
      throw error
    })
    return pending
  }
}
import type { AppUpdater } from "electron-updater"

// Capture the same launch environment that selects the sidecar before the login shell is loaded.
export const sharedSidecar = process.env.ORCHESTRA_SIDECAR === "shared"

export function configureUpdater(
  updater: Pick<AppUpdater, "logger" | "channel" | "allowPrerelease" | "allowDowngrade" | "autoDownload" | "autoInstallOnAppQuit">,
  logger: AppUpdater["logger"],
) {
  updater.logger = logger
  updater.channel = "latest"
  updater.allowPrerelease = false
  updater.allowDowngrade = false
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
}

