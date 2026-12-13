export * as GeminiInstructionProfile from "./instruction-profile"

import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import type { ModelV2 } from "@orchestra/core/model"
import { Effect } from "effect"

/** Official rules limit, before native aggregate token budgeting. No truncation is permitted here. */
export const MAX_INSTRUCTION_BYTES = 24_000

export type Options = {
  /** Caller-owned storage outside the native cwd; each Session gets an auxiliary workspace. */
  readonly root: string
} & ({
  /** Omitted mode preserves the existing AGENTS.md carrier and its v1 identity. */
  readonly mode?: undefined
} | {
  readonly mode: "managed"
  /** Canonical Core workspace, separate from the owned native working directory. */
  readonly coreWorkspace: string
})

export interface Profile {
  readonly identity: string
  readonly directory: string
  readonly file: string
  /** Managed primary agent selected by the native --agent option. */
  readonly agentName?: string
  /** Explicitly bound rule, reread by the native agent before every turn. */
  readonly ruleFile?: string
}

/** Snapshot only stable invocation identity. Caller environment and native account files are untouched. */
export function snap(
  options: Options,
  coreSessionID: string | undefined,
  invocation: {
    readonly executable: string
    readonly cwd: string
    readonly canonical: ModelV2.Ref | undefined
    readonly native: { readonly model: string; readonly thoughtLevel?: string }
  },
): Profile {
  const canonical = invocation.canonical
  if (!validIdentity(coreSessionID) || !canonical || !validIdentity(canonical.providerID) ||
      !validIdentity(canonical.id) || (canonical.variant !== undefined && !validIdentity(canonical.variant)) ||
      !validIdentity(invocation.native.model) ||
      (invocation.native.thoughtLevel !== undefined && !validIdentity(invocation.native.thoughtLevel)))
    throw new Error("Invalid Gemini instruction profile Session or model identity")
  const root = absolute(options.root)
  const cwd = absolute(invocation.cwd)
  const executable = absolute(invocation.executable)
  const relative = path.relative(cwd, root)
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)))
    throw new Error("Gemini instruction profile root must be outside the canonical workspace")
  const scope = [coreSessionID, cwd]
  const directory = path.join(root, digest(scope))
  if (options.mode === "managed") {
    const coreWorkspace = absolute(options.coreWorkspace)
    const agentName = `orchestra-core-${digest(scope).slice(0, 32)}`
    const ruleFile = path.join(directory, "AGENTS.md")
    return Object.freeze({
      identity: digest({
        version: 3, mode: "managed", root, scope, coreWorkspace, executable,
        canonical: [canonical.providerID, canonical.id, canonical.variant],
        native: [invocation.native.model, invocation.native.thoughtLevel],
        source: managedSource(agentName, ruleFile),
      }),
      directory,
      file: path.join(directory, ".agents", "agents", `${agentName}.md`),
      agentName,
      ruleFile,
    })
  }
  if (options.mode !== undefined) throw new Error("Invalid Gemini instruction profile mode")
  // Keep this serialized v1 preimage unchanged for existing private conversations.
  return Object.freeze({
    identity: digest({
      version: 1, root, scope, executable,
      canonical: [canonical.providerID, canonical.id, canonical.variant],
      native: [invocation.native.model, invocation.native.thoughtLevel],
    }),
    directory,
    file: path.join(directory, "AGENTS.md"),
  })
}

/** Bind the stable profile to the native identity returned by ACP, without owning another session store. */
export function binding(profile: Profile, nativeSessionID: string) {
  if (!validIdentity(nativeSessionID)) throw new Error("Invalid Gemini instruction profile native Session identity")
  return digest([profile.identity, nativeSessionID])
}

/** Acquire before native startup; child cleanup must finish before this source closes and delivery is acknowledged. */
export function open(profile: Profile, text: string) {
  return Effect.gen(function* () {
    const content = yield* Effect.try({
      try: () => {
        if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > MAX_INSTRUCTION_BYTES)
          throw new Error("Gemini instructions exceed the 24,000 UTF-8 byte rule limit")
        const bytes = Buffer.from(text, "utf8")
        if (bytes.toString("utf8") !== text)
          throw new Error("Gemini instructions must preserve valid UTF-8 text")
        // Native @ includes and file references resolve from the auxiliary workspace. Refuse
        // their syntax rather than expanding files or silently changing canonical instruction meaning.
        if (/@\S/u.test(text))
          throw new Error("Gemini instruction files do not support @includes or @file references")
        if (Boolean(profile.agentName) !== Boolean(profile.ruleFile))
          throw new Error("Invalid Gemini managed instruction sources")
        return bytes
      },
      catch: (error) => error,
    })
    yield* Effect.tryPromise({
      try: async () => {
        await fs.mkdir(profile.directory, { recursive: true, mode: 0o700 })
        if (!(await fs.lstat(profile.directory)).isDirectory())
          throw new Error("Invalid Gemini instruction profile directory")
        if (profile.agentName) {
          // Check each owned descendant before following it to the next level.
          for (const directory of [path.join(profile.directory, ".agents"), path.dirname(profile.file)]) {
            await fs.mkdir(directory, { recursive: true, mode: 0o700 })
            if (!(await fs.lstat(directory)).isDirectory())
              throw new Error("Invalid Gemini managed agent directory")
          }
        }
      },
      catch: () => new Error("Gemini instruction profile preparation failed"),
    })
    // Native resume retains the agent body. Its explicit rule is the refreshable system channel.
    yield* openFile(profile.file, profile.agentName && profile.ruleFile
      ? Buffer.from(managedSource(profile.agentName, profile.ruleFile), "utf8") : content)
    if (profile.ruleFile) yield* openFile(profile.ruleFile, content)
  })
}

function openFile(file: string, content: Buffer) {
  return Effect.gen(function* () {
    const owned = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: () => fs.open(file, "wx", 0o600),
        catch: (error) => new Error(hasCode(error, "EEXIST")
          ? "Gemini instruction file already exists"
          : "Gemini instruction profile preparation failed"),
      }),
      (opened) => Effect.promise(() => Promise.all([opened.stat(), fs.lstat(file)])
        .then(async ([created, current]) => {
          if (!current.isFile() || current.dev !== created.dev || current.ino !== created.ino)
            throw new Error("Gemini instruction file was replaced")
          await fs.unlink(file)
        })
        .catch((error: unknown) => {
          if (!hasCode(error, "ENOENT")) throw new Error("Gemini instruction profile cleanup failed")
        })
        .finally(() => opened.close().catch(() => {
          throw new Error("Gemini instruction profile close failed")
        }))),
    )
    yield* Effect.tryPromise({
      try: () => owned.writeFile(content),
      catch: () => new Error("Gemini instruction profile write failed"),
    })
  })
}

/** CLI v1.1.15+ supports explicit rules without inheriting ambient customizations. */
function managedSource(agentName: string, ruleFile: string) {
  return `---\nname: ${agentName}\ndescription: Run the current Orchestra Core turn.\nmainAgent: true\nsubagent: false\ntools: []\ncommandExecutionPolicy: "off"\ninheritMcp: false\ninheritCustomizations: false\nexcludeDefaultComponents: false\nskills: []\nplugins: []\nrules:\n  - ${JSON.stringify(ruleFile)}\n---\n\n# System Prompt\n\nFollow the current Orchestra Core instructions supplied by the explicitly bound rule.\n`
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function absolute(value: string) {
  if (typeof value !== "string" || !value || value !== value.trim() ||
      /[\x00-\x1f\x7f]/.test(value) || !path.isAbsolute(value))
    throw new Error("Gemini instruction profile requires explicit absolute paths")
  return path.resolve(value)
}

function validIdentity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}

function hasCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code
}

