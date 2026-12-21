export * as InstalledRuntime from "./installed-runtime"

import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"

export interface Options {
  /** Fixed executable filename supplied by product composition, not project configuration. */
  readonly name: string
  /** An explicit owner override is authoritative; a failed override never falls back to PATH. */
  readonly executable?: string
  readonly environment: Readonly<Record<string, string | undefined>>
}

export type Result =
  | { readonly status: "installed"; readonly executable: string; readonly env: Readonly<Record<string, string>> }
  | { readonly status: "unavailable"; readonly reason: "not-installed" | "invalid-executable" }

/** Resolve an installed file without starting it or inspecting native credentials.
 * The global caller owns the service cwd and supplies the owner's environment.
 */
export function resolve(options: Options): Effect.Effect<Result> {
  const name = options.name
  const executable = options.executable
  const env: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(
    Object.entries(options.environment).filter((entry): entry is [string, string] => entry[1] !== undefined),
  ))
  return Effect.gen(function* () {
    if (!name || name === "." || name === ".." || /[\\/\0]/.test(name) ||
        (executable !== undefined && !path.isAbsolute(executable)))
      return { status: "unavailable", reason: "invalid-executable" } as const

    // Empty and relative entries would consult an ambient/project cwd. Never resolve them.
    const candidates = executable !== undefined ? [executable]
      : (env.PATH ?? "").split(path.delimiter).filter((directory) => path.isAbsolute(directory))
        .map((directory) => path.join(directory, name))
    const failures = new Set<"not-installed" | "invalid-executable">()
    for (const candidate of candidates) {
      const found = yield* Effect.tryPromise({
        try: async () => {
          const resolved = await fs.realpath(candidate)
          if (!(await fs.stat(resolved)).isFile()) throw new Error("Not a regular executable")
          await fs.access(resolved, process.platform === "win32" ? constants.F_OK : constants.X_OK)
          return resolved
        },
        catch: (error): "not-installed" | "invalid-executable" =>
          typeof error === "object" && error !== null && "code" in error &&
            (error.code === "ENOENT" || error.code === "ENOTDIR") ? "not-installed" : "invalid-executable",
      }).pipe(Effect.match({
        onFailure: (reason) => ({ status: "unavailable", reason } as const),
        onSuccess: (resolved) => ({ status: "installed", executable: resolved, env } as const),
      }))
      if (found.status === "installed") return found
      failures.add(found.reason)
    }
    return { status: "unavailable", reason: executable !== undefined || failures.has("invalid-executable")
      ? "invalid-executable" : "not-installed" } as const
  })
}
