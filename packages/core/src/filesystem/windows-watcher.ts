export * as WindowsWatcher from "./windows-watcher"

import path from "node:path"
import type { AsyncSubscription, Options, SubscribeCallback } from "@parcel/watcher"
import { Glob } from "../util/glob"

// Parcel can free an OVERLAPPED before its pending completion (#262). Chokidar owns the
// runtime watch handles and reconciles directory entries when Bun coalesces notifications.
export async function subscribe(directory: string, receive: SubscribeCallback, options?: Options): Promise<AsyncSubscription> {
  const { watch } = await import("chokidar")
  const ignored = (options?.ignore ?? []).map((pattern) =>
    (path.isAbsolute(pattern) ? path.relative(directory, pattern) : pattern).replaceAll("\\", "/").toLowerCase(),
  )
  let active = true
  let closing: Promise<void> | undefined
  const watcher = watch(directory, {
    ignoreInitial: true,
    atomic: false,
    followSymlinks: false,
    disableGlobbing: true,
    usePolling: false,
    ignored: (file) => {
      const relative = path.relative(directory, file)
      if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return true
      if (relative === "") return false
      const parts = relative.replaceAll("\\", "/").toLowerCase().split("/")
      return ignored.some((pattern) => parts.some((_, index) => Glob.match(pattern, parts.slice(0, index + 1).join("/"))))
    },
  })
  const failure = await new Promise<void>((resolve, reject) => {
    watcher.once("ready", resolve)
    watcher.on("error", (error) => {
      if (!active) return
      receive(error, [])
      reject(error)
    })
    watcher.on("all", (event, file) => {
      if (!active) return
      const type = event === "add" || event === "addDir" ? "create" : event === "change" ? "update" : "delete"
      receive(null, [{ path: path.resolve(file), type }])
    })
  }).then(() => undefined, (cause: unknown) => cause)
  if (failure !== undefined) {
    active = false
    await watcher.close()
    throw failure
  }
  return {
    unsubscribe: () => {
      active = false
      closing ??= watcher.close()
      return closing
    },
  }
}
