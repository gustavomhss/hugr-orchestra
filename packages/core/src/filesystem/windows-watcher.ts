export * as WindowsWatcher from "./windows-watcher"

import { lstatSync, watch } from "node:fs"
import path from "node:path"
import type { AsyncSubscription, Options, SubscribeCallback } from "@parcel/watcher"
import { Glob } from "../util/glob"

// Parcel's Windows backend can free an OVERLAPPED while its read completion is still pending (#262).
// The runtime's FSWatcher owns cancellation and handle lifetime together.
export async function subscribe(directory: string, receive: SubscribeCallback, options?: Options): Promise<AsyncSubscription> {
  const ignored = (options?.ignore ?? []).map((pattern) =>
    (path.isAbsolute(pattern) ? path.relative(directory, pattern) : pattern).replaceAll("\\", "/").toLowerCase(),
  )
  let active = true
  const watcher = watch(directory, { recursive: true }, (event, filename) => {
    if (!active) return
    if (filename === null) {
      receive(new Error(`Windows file watcher received an event without a path in ${directory}`), [])
      return
    }
    const file = path.resolve(directory, filename)
    const relative = path.relative(directory, file)
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return
    const parts = relative.replaceAll("\\", "/").toLowerCase().split("/")
    if (ignored.some((pattern) => parts.some((_, index) => Glob.match(pattern, parts.slice(0, index + 1).join("/"))))) return
    let exists: boolean
    try {
      exists = lstatSync(file, { throwIfNoEntry: false }) !== undefined
    } catch (cause) {
      receive(cause instanceof Error ? cause : new Error(String(cause)), [])
      return
    }
    receive(null, [{ path: file, type: exists ? event === "rename" ? "create" : "update" : "delete" }])
  })
  const closed = new Promise<void>((resolve) => watcher.once("close", () => {
    active = false
    resolve()
  }))
  watcher.on("error", (error) => {
    if (!active) return
    active = false
    watcher.close()
    receive(error, [])
  })
  return {
    unsubscribe: () => {
      if (active) {
        active = false
        watcher.close()
      }
      return closed
    },
  }
}
