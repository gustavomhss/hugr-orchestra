export * as NativeConfiguration from "./native-configuration"

import fs from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"

export interface Options {
  /** The captured native HOME, unchanged from the installed runtime owner. */
  readonly home: string
  /** The host-owned native cwd, never the canonical project directory. */
  readonly workspace: string
  /** Only the host-owned directories supplied with native --add-dir. */
  readonly additionalDirectories?: ReadonlyArray<string>
}

export type Policy =
  | { readonly status: "ready" }
  | {
    readonly status: "unavailable"
    readonly reason: "native-hooks-configured" | "native-discovery-unsupported" | "native-configuration-unavailable"
    readonly message: string
  }

const MAX_SOURCE_BYTES = 64 * 1024
const MAX_ANCESTORS = 128
const workspaceFolders = [".agents", ".agent", "_agents", "_agent"] as const
const events = ["SessionStart", "PreToolUse", "PostToolUse", "PreInvocation", "PostInvocation", "Stop"] as const
const ready: Policy = { status: "ready" }
const unavailable = (message: string): Policy => ({
  status: "unavailable", reason: "native-configuration-unavailable", message,
})
const unsupported = (message: string): Policy => ({
  status: "unavailable", reason: "native-discovery-unsupported", message,
})
const invalid = () => unavailable("Native Gemini configuration could not be read completely. Repair its hooks or plugin configuration and retry.")
const object = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined

/**
 * Read-only admission for configured native hooks, not a native hook-disable switch or OS sandbox.
 *
 * Documented sources:
 * https://antigravity.google/docs/hooks/ — global/workspace/plugin hooks; enabled:false disables a group.
 * https://antigravity.google/docs/ide/extensions/acp/#hooks — ACP uses the same hooks, before/after turns.
 * https://antigravity.google/docs/customization-discovery/ — workspace aliases, repository ancestors,
 *   plugins/ and plugins.json; a non-repository workspace checks only its own directory.
 * https://antigravity.google/docs/settings/ — global plugins live under ~/.gemini/config/plugins/.
 *
 * This bounded managed route refuses a repository ancestor instead of reading another project's
 * discovery files or personal_customization_dir. It also refuses installed/indirect plugins rather
 * than approximating their loader. Credential stores, status reports and canonical projects are
 * never inputs. The caller re-runs this check immediately before each native spawn.
 */
export function check(options: Options): Effect.Effect<Policy> {
  const captured = {
    home: options.home,
    workspace: options.workspace,
    additionalDirectories: [...(options.additionalDirectories ?? [])],
  }
  return Effect.promise(async () => {
    try {
      if (!absolute(captured.home) || !absolute(captured.workspace) ||
          captured.additionalDirectories.some((directory) => !absolute(directory)))
        return unavailable("Managed Gemini requires an absolute native HOME and owned native workspace directories.")
      if (captured.additionalDirectories.length > 8)
        return unavailable("Managed Gemini received more auxiliary workspace directories than its configuration inspection budget supports.")

      const directories = [...new Set([captured.workspace, ...captured.additionalDirectories].map((directory) => path.resolve(directory)))]
      const canonicalDirectories: string[] = []
      for (const directory of directories) {
        const entry = await stat(directory)
        if (!entry?.isDirectory())
          return unavailable("The owned native Gemini workspace or instruction directory is unavailable.")
        const canonical = await fs.realpath(directory)
        // Parent aliases such as macOS /var are normal. Inspect both chains for native repository
        // inheritance; the final workspace itself must still be a real host-owned directory.
        for (const candidate of new Set([directory, canonical])) {
          if (await repositoryAncestor(candidate))
            return unsupported("Managed Gemini workspaces must be outside repositories. Choose an owned native workspace and profile root outside repository ancestors.")
        }
        canonicalDirectories.push(canonical)
      }

      const home = await stat(captured.home)
      if (!home?.isDirectory()) return unavailable("The captured native Gemini HOME is unavailable.")
      const scopes = [
        path.join(captured.home, ".gemini", "config"),
        ...canonicalDirectories.flatMap((directory) => workspaceFolders.map((folder) => path.join(directory, folder))),
      ]
      for (const scope of new Set(scopes)) {
        const policy = await inspectScope(scope)
        if (policy.status !== "ready") return policy
      }
      return ready
    } catch {
      return invalid()
    }
  })
}

function absolute(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim() &&
    !/[\x00-\x1f\x7f]/.test(value) && path.isAbsolute(value)
}

async function stat(file: string) {
  try { return await fs.lstat(file) } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return undefined
    throw error
  }
}

async function repositoryAncestor(directory: string) {
  let current = directory
  for (let count = 0; count < MAX_ANCESTORS; count++) {
    // Both a .git directory and a worktree's .git file establish repository discovery.
    if (await stat(path.join(current, ".git"))) return true
    const parent = path.dirname(current)
    if (parent === current) return false
    current = parent
  }
  throw new Error("Native workspace ancestry exceeded the inspection budget")
}

async function inspectScope(directory: string): Promise<Policy> {
  const entry = await stat(directory)
  if (!entry) return ready
  if (!entry.isDirectory())
    return unsupported("Native Gemini customization directories must be direct directories, without linked or unsupported discovery sources.")

  const hooks = await readObject(path.join(directory, "hooks.json"))
  if (hooks !== undefined) {
    for (const group of Object.values(hooks)) {
      const fields = object(group)
      if (!fields || (fields.enabled !== undefined && typeof fields.enabled !== "boolean") ||
          Object.keys(fields).some((key) => key !== "enabled" && !events.some((event) => event === key)) ||
          events.some((event) => fields[event] !== undefined && !Array.isArray(fields[event])))
        return invalid()
      if (fields.enabled !== false && events.some((event) => Array.isArray(fields[event]) && fields[event].length > 0))
        return {
          status: "unavailable", reason: "native-hooks-configured",
          message: "Managed Gemini requires native hooks to be absent or disabled. Disable the active hook groups in the native CLI's /hooks panel and retry.",
        }
    }
  }

  const plugins = path.join(directory, "plugins")
  const pluginDirectory = await stat(plugins)
  if (pluginDirectory) {
    if (!pluginDirectory.isDirectory())
      return unsupported("Native Gemini plugin discovery is configured through an unsupported linked or non-directory source.")
    const opened = await fs.opendir(plugins)
    try {
      if (await opened.read())
        return unsupported("Managed Gemini currently requires no installed native plugins. Plugin hook discovery is not admitted for this managed runtime.")
    } finally { await opened.close() }
  }

  const manifest = await readObject(path.join(directory, "plugins.json"))
  if (manifest !== undefined) {
    if (Object.keys(manifest).some((key) => key !== "entries" && key !== "inherits" && key !== "exclude") ||
        ["entries", "inherits", "exclude"].some((key) => manifest[key] !== undefined && !Array.isArray(manifest[key])) ||
        (Array.isArray(manifest.exclude) && manifest.exclude.some((value) => typeof value !== "string")))
      return invalid()
    if ((Array.isArray(manifest.entries) && manifest.entries.length > 0) ||
        (Array.isArray(manifest.inherits) && manifest.inherits.length > 0))
      return unsupported("Managed Gemini does not admit indirect plugin discovery. Use native configuration without plugin manifest entries or inherited plugin manifests.")
  }
  return ready
}

async function readObject(file: string): Promise<Record<string, unknown> | undefined> {
  const entry = await stat(file)
  if (!entry) return undefined
  if (!entry.isFile() || entry.size > MAX_SOURCE_BYTES) throw new Error("Unsupported native configuration file")
  const opened = await fs.open(file, "r")
  try {
    const buffer = Buffer.alloc(MAX_SOURCE_BYTES + 1)
    let used = 0
    while (used < buffer.length) {
      const read = await opened.read(buffer, used, buffer.length - used, used)
      if (read.bytesRead === 0) break
      used += read.bytesRead
    }
    if (used > MAX_SOURCE_BYTES) throw new Error("Native configuration exceeded the inspection budget")
    const bytes = buffer.subarray(0, used)
    const text = bytes.toString("utf8")
    if (!Buffer.from(text, "utf8").equals(bytes)) throw new Error("Native configuration is not valid UTF-8")
    const value = object(JSON.parse(text))
    if (!value) throw new Error("Native configuration is not an object")
    return value
  } finally { await opened.close() }
}
