export * as WindowsWatcher from "./windows-watcher"

import path from "node:path"
import { realpath } from "node:fs/promises"
import type { AsyncSubscription, Options, SubscribeCallback } from "@parcel/watcher"
import { matchGlob } from "../util/glob-match"

// Parcel can free an OVERLAPPED before its pending completion (#262). Chokidar owns the
// runtime watch handles and reconciles directory entries when Bun coalesces notifications.
export async function subscribe(directory: string, receive: SubscribeCallback, options?: Options): Promise<AsyncSubscription> {
  const { watch } = await import("chokidar")
  const root = await realpath(directory)
  const ignored = (options?.ignore ?? []).map((pattern) =>
    (path.isAbsolute(pattern) ? relative(pattern) : pattern).replaceAll("\\", "/").toLowerCase(),
  )
  let active = true
  let closing: Promise<void> | undefined
  const watcher = watch(root, {
    ignoreInitial: true,
    atomic: false,
    followSymlinks: false,
    disableGlobbing: true,
    usePolling: false,
    ignored: (file) => {
      const location = path.relative(root, file)
      if (location === ".." || location.startsWith(`..${path.sep}`) || path.isAbsolute(location)) return true
      if (location === "") return false
      const parts = location.replaceAll("\\", "/").toLowerCase().split("/")
      return ignored.some((pattern) => parts.some((_, index) => matchGlob(pattern, parts.slice(0, index + 1).join("/"))))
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
      receive(null, [{ path: path.resolve(directory, path.relative(root, file)), type }])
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

  function relative(file: string) {
    const location = path.relative(directory, file)
    if (location === ".." || location.startsWith(`..${path.sep}`) || path.isAbsolute(location)) return path.relative(root, file)
    return location
  }
}
