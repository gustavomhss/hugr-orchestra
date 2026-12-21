export * as ZCodeInstructionProfile from "./instruction-profile"

import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"

/** The pinned native loader applies this limit separately to each instruction source. */
export const MAX_INSTRUCTION_BYTES = 100 * 1024

// Native user configuration disables plugin contributions and default MCP discovery. Workspace
// hook admission and official plugin preparation retain their separate native owners.
const NATIVE_CONFIG = JSON.stringify({
  plugins: { enabled: false },
  hooks: { enabled: false, events: {} },
  features: { mcp: false },
}) + "\n"

type Paths = {
  readonly root: string
  readonly storageRoot: string
  readonly sessionDatabase: string
  readonly personalProviderConfig: string
}

export type Options = Paths & (
  | {
      readonly configuration: "isolated"
      readonly credentialsFile: string
      readonly builtinProviderConfig: string
    }
  | {
      readonly configuration: "standalone"
      /** Native login and the native standalone registry use this root; Orchestra never reads its credentials. */
      readonly nativeDataRoot: string
      readonly coreWorkspace: string
      readonly nativeExecutable: string
    }
)

export type Profile = ReturnType<typeof snap>

/** Pure, caller-owned configuration snapshot; it never discovers or reads native account files. */
export function snap(
  options: Options,
  env: Record<string, string | undefined>,
  coreSessionID: string,
  nativeSessionID: string,
  workspace: { readonly workspacePath: string; readonly workspaceKey: string },
) {
  if ((options.configuration !== "isolated" && options.configuration !== "standalone") || !validIdentity(coreSessionID) ||
      !validIdentity(nativeSessionID) || !validIdentity(workspace.workspaceKey) ||
      workspace.workspaceKey !== workspace.workspacePath)
    throw new Error("Invalid ZCode instruction profile identity or configuration")
  // Preserve the v2 field order as well as its values: it is part of the existing digest.
  const paths = options.configuration === "isolated" ? {
    root: absolute(options.root),
    storageRoot: absolute(options.storageRoot),
    sessionDatabase: absolute(options.sessionDatabase),
    credentialsFile: absolute(options.credentialsFile),
    builtinProviderConfig: absolute(options.builtinProviderConfig),
    personalProviderConfig: absolute(options.personalProviderConfig),
  } : {
    root: absolute(options.root),
    storageRoot: absolute(options.storageRoot),
    sessionDatabase: absolute(options.sessionDatabase),
    personalProviderConfig: absolute(options.personalProviderConfig),
    nativeDataRoot: absolute(options.nativeDataRoot),
    coreWorkspace: absolute(options.coreWorkspace),
    nativeExecutable: absolute(options.nativeExecutable),
  }
  absolute(workspace.workspacePath)
  const scope = [coreSessionID, nativeSessionID, workspace.workspacePath, workspace.workspaceKey]
  const home = path.join(paths.root, createHash("sha256").update(JSON.stringify(scope)).digest("hex"))
  const bindings = {
    ZCODE_STORAGE_DIR: paths.storageRoot,
    ZCODE_SESSION_DB_PATH: paths.sessionDatabase,
    ...(options.configuration === "isolated" ? {
      ZCODE_CREDENTIALS_FILE: absolute(options.credentialsFile),
      ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: absolute(options.builtinProviderConfig),
    } : { ZCODE_DATA_BASE_DIR: absolute(options.nativeDataRoot) }),
    ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: paths.personalProviderConfig,
  }
  for (const [name, value] of Object.entries(bindings))
    if (env[name] !== undefined && absolute(env[name]) !== value)
      throw new Error("Conflicting ZCode instruction profile environment")
  if ((env.ZCODE_SESSION_DB !== undefined && absolute(env.ZCODE_SESSION_DB) !== paths.sessionDatabase) ||
      (options.configuration === "isolated" && env.ZCODE_DATA_BASE_DIR !== undefined) ||
      (options.configuration === "standalone" &&
        (env.ZCODE_CREDENTIALS_FILE !== undefined || env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE !== undefined)))
    throw new Error("Conflicting ZCode instruction profile environment")
  const environment: Record<string, string | undefined> = { ...env, ...bindings, HOME: home, USERPROFILE: home }
  delete environment.ZCODE_SESSION_DB
  if (options.configuration === "isolated") delete environment.ZCODE_DATA_BASE_DIR
  return Object.freeze({
    // Policy changes cannot silently alter an already-bound native conversation. The home remains
    // stable; existing delivery identity checks refuse v1 profiles before preparing either file.
    identity: createHash("sha256").update(JSON.stringify({ version: options.configuration === "isolated" ? 2 : 3,
      configuration: options.configuration, paths, scope, nativeConfig: NATIVE_CONFIG }))
      .digest("hex"),
    home,
    env: Object.freeze(environment),
    file: path.join(home, ".zcode", "AGENTS.md"),
    configFile: path.join(home, ".zcode", "cli", "config.json"),
  })
}

/** Acquire before native startup; its scope must outlive the child and close before delivery acknowledgment. */
export function open(profile: Profile, text: string) {
  return Effect.gen(function* () {
    const content = yield* Effect.try({
      try: () => {
        if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > MAX_INSTRUCTION_BYTES)
          throw new Error("ZCode instructions exceed the native source byte limit")
        const bytes = Buffer.from(text, "utf8")
        if (bytes.toString("utf8") !== text)
          throw new Error("ZCode instructions must preserve valid UTF-8 text")
        return bytes
      },
      catch: (error) => error,
    })
    for (const source of [
      { file: profile.file, content, name: "instruction" },
      { file: profile.configFile, content: NATIVE_CONFIG, name: "native configuration" },
    ]) {
      const file = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: async () => {
            await fs.mkdir(profile.home, { recursive: true, mode: 0o700 })
            if (!(await fs.lstat(profile.home)).isDirectory())
              throw new Error("Invalid ZCode instruction profile directory")
            await fs.mkdir(path.dirname(source.file), { recursive: true, mode: 0o700 })
            if (!(await fs.lstat(path.dirname(source.file))).isDirectory())
              throw new Error("Invalid ZCode instruction profile directory")
            return fs.open(source.file, "wx", 0o600)
          },
          catch: (error) => new Error(hasCode(error, "EEXIST")
            ? `ZCode ${source.name} file already exists`
            : "ZCode instruction profile preparation failed"),
        }),
        (owned) => Effect.promise(() => Promise.all([owned.stat(), fs.lstat(source.file)])
          .then(async ([created, current]) => {
            if (!current.isFile() || current.dev !== created.dev || current.ino !== created.ino)
              throw new Error(`ZCode ${source.name} file was replaced`)
            await fs.unlink(source.file)
          })
          .catch((error: unknown) => {
            if (!hasCode(error, "ENOENT")) throw new Error("ZCode instruction profile cleanup failed")
          })
          .finally(() => owned.close().catch(() => {
            throw new Error("ZCode instruction profile close failed")
          }))),
      )
      yield* Effect.tryPromise({
        try: () => file.writeFile(source.content),
        catch: () => new Error("ZCode instruction profile write failed"),
      })
    }
  })
}

function absolute(value: string | undefined) {
  if (typeof value !== "string" || !value || value !== value.trim() ||
      /[\x00-\x1f\x7f]/.test(value) || !path.isAbsolute(value))
    throw new Error("ZCode instruction profile requires explicit absolute paths")
  return path.resolve(value)
}

function validIdentity(value: string) {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}

function hasCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code
}

