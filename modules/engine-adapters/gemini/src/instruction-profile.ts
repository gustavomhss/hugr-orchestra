export * as GeminiInstructionProfile from "./instruction-profile"

import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import type { ModelV2 } from "@orchestra/core/model"
import { Effect } from "effect"

/** Official rules limit, before native aggregate token budgeting. No truncation is permitted here. */
export const MAX_INSTRUCTION_BYTES = 24_000

export interface Options {
  /** Caller-owned storage outside the canonical project; each Session gets an auxiliary workspace. */
  readonly root: string
}

export type Profile = ReturnType<typeof snap>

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
) {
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
        return bytes
      },
      catch: (error) => error,
    })
    const file = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: async () => {
          await fs.mkdir(profile.directory, { recursive: true, mode: 0o700 })
          if (!(await fs.lstat(profile.directory)).isDirectory())
            throw new Error("Invalid Gemini instruction profile directory")
          return fs.open(profile.file, "wx", 0o600)
        },
        catch: (error) => new Error(hasCode(error, "EEXIST")
          ? "Gemini instruction file already exists"
          : "Gemini instruction profile preparation failed"),
      }),
      (owned) => Effect.promise(() => Promise.all([owned.stat(), fs.lstat(profile.file)])
        .then(async ([created, current]) => {
          if (!current.isFile() || current.dev !== created.dev || current.ino !== created.ino)
            throw new Error("Gemini instruction file was replaced")
          await fs.unlink(profile.file)
        })
        .catch((error: unknown) => {
          if (!hasCode(error, "ENOENT")) throw new Error("Gemini instruction profile cleanup failed")
        })
        .finally(() => owned.close().catch(() => {
          throw new Error("Gemini instruction profile close failed")
        }))),
    )
    yield* Effect.tryPromise({
      try: () => file.writeFile(content),
      catch: () => new Error("Gemini instruction profile write failed"),
    })
  })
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
