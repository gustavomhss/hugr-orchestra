export * as ActivityIsolationPolicy from "./activity-isolation-policy"

import type { ChildProcess } from "effect/unstable/process"
import path from "node:path"

// Only the authenticated Desktop-owned sidecar binds this policy, for its lifetime.
let isolatedExecutables: ReadonlySet<string> | undefined

export function bindActivityIsolation(json: string) {
  const files: unknown = JSON.parse(json)
  if (!Array.isArray(files) || files.length > 32 || !files.every((file): file is string =>
    typeof file === "string" && file.length <= 4096 && !file.includes("\0") &&
    path.posix.isAbsolute(file) && path.posix.normalize(file) === file && file !== "/",
  )) throw new Error("Activity isolation requires up to 32 exact absolute executable paths")
  const current = new Set(files)
  isolatedExecutables = current
  return () => {
    if (isolatedExecutables === current) isolatedExecutables = undefined
  }
}

export function activityIsolationRequested(command: ChildProcess.Command) {
  return command._tag === "StandardCommand" && !command.options.shell && isolatedExecutables?.has(command.command) === true
}
