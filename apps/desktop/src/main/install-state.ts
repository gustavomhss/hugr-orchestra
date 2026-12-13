import { existsSync, readdirSync } from "node:fs"

export function existingAppState(userDataPath: string) {
  return existsSync(userDataPath) && hasExistingAppState(readdirSync(userDataPath, { withFileTypes: true }))
}

export function hasExistingAppState(entries: Array<{ name: string; isDirectory: () => boolean }>) {
  return entries.some((entry) => {
    if (entry.name === "orchestra.settings") return true
    if (entry.name.endsWith(".dat")) return true
    if (/^window-state-.+\.json$/.test(entry.name)) return true
    return entry.isDirectory() && entry.name === "orchestra"
  })
}
