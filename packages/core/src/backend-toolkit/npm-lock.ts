import { readFileSync } from "node:fs"
import path from "node:path"

/** A compiled pack imports the embedded file's path. A source loader may supply the parsed JSON. */
export function readPackageLock(source: string | object, moduleURL: string) {
  const lock: unknown =
    typeof source === "string"
      ? JSON.parse(readFileSync(path.isAbsolute(source) ? source : new URL(source, moduleURL), "utf8"))
      : source
  return JSON.stringify(lock, null, 2) + "\n"
}
