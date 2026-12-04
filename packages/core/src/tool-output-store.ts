export * as ToolOutputStore from "./tool-output-store"

import path from "path"
import { createHash, randomUUID } from "node:crypto"
import { Context, Duration, Effect, Exit, Layer, Option, Schedule, Schema } from "effect"
import type { LeanCoverage } from "@orchestra/schema/lean-coverage"
import { Config } from "./config"
import { FSUtil } from "./fs-util"
import { Global } from "./global"
import { makeGlobalNode, makeLocationNode } from "./effect/app-node"
import { SessionSchema } from "./session/schema"
import { LeanProfilePreferences } from "./session/lean-profile-preferences"
import { LeanOutput } from "./tool/lean-output"
import { ToolTextProjection } from "./tool/text-projection"
import { Identifier } from "./util/identifier"
import type { ToolOutput } from "@orchestra/llm"

export const MAX_LINES = 2_000
export const MAX_BYTES = 50 * 1024
export const RETENTION = Duration.days(7)

export const MANAGED_DIRECTORY = "tool-output"
export const MAX_RETAINED_BYTES = 16 * 1024 * 1024

/** An internal handle; possession never authorizes reading its original source. */
export interface RetainedArtifact {
  readonly path: string
  readonly digest: string
  readonly bytes: number
  readonly length: number
}

/** Data-only ownership receipt, populated after exclusive creation and before the write can suspend. */
export interface Retention {
  artifact?: RetainedArtifact
}

export interface BoundInput {
  readonly sessionID: SessionSchema.ID
  readonly toolCallID: string
  readonly output: ToolOutput
}

export interface BoundResult {
  readonly output: ToolOutput
  readonly outputPaths: ReadonlyArray<string>
}

export class StorageError extends Schema.TaggedErrorClass<StorageError>()("ToolOutputStore.StorageError", {
  operation: Schema.Literals(["encode", "write", "read", "verify", "remove"]),
  cause: Schema.Defect(),
}) {
  override get message() {
    const detail = this.cause instanceof Error ? this.cause.message : String(this.cause)
    return `Failed to ${this.operation} tool output${detail ? `: ${detail}` : ""}`
  }
}

export type Error = StorageError

/** Lean controls for one project directory, read per call after execution so a dashboard toggle applies at once. */
export interface Lean {
  readonly enabled: boolean
  readonly unavailable?: "config_unavailable" | "preferences_unavailable" | "preferences_scope_mismatch"
  readonly items?: LeanCoverage.Settings
  readonly profileID?: string
  /** Data root of the Lean store of complete originals. */
  readonly root: string
}

export interface Interface {
  readonly limits: () => Effect.Effect<{ readonly maxLines: number; readonly maxBytes: number }>
  readonly lean: (owner: LeanProfilePreferences.Owner) => Effect.Effect<Lean>
  readonly bound: (input: BoundInput) => Effect.Effect<BoundResult, Error>
  readonly cleanup: () => Effect.Effect<void>
  readonly retain: (content: string, retention?: Retention) => Effect.Effect<RetainedArtifact, Error>
  readonly load: (artifact: RetainedArtifact) => Effect.Effect<string, Error>
  readonly remove: (artifact: RetainedArtifact) => Effect.Effect<void, Error>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/ToolOutputStore") {}

const takePrefix = (input: string, maximumBytes: number) => {
  let bytes = 0
  let content = ""
  for (const char of input) {
    const size = Buffer.byteLength(char, "utf-8")
    if (bytes + size > maximumBytes) break
    content += char
    bytes += size
  }
  return content
}

const takeSuffix = (input: string, maximumBytes: number) => {
  let bytes = 0
  const content: string[] = []
  for (const char of Array.from(input).toReversed()) {
    const size = Buffer.byteLength(char, "utf-8")
    if (bytes + size > maximumBytes) break
    content.unshift(char)
    bytes += size
  }
  return content.join("")
}

const preview = (text: string, maxLines: number, maxBytes: number) => {
  const source = ToolTextProjection.identity(text)
  const lines = text.split("\n")
  const headLines = Math.ceil(maxLines / 2)
  const tailLines = Math.floor(maxLines / 2)
  const head = ToolTextProjection.slice(source, 0, lines.slice(0, headLines).join("\n").length)
  const tail = tailLines > 0
    ? ToolTextProjection.slice(source, text.length - lines.slice(lines.length - tailLines).join("\n").length)
    : ToolTextProjection.literal("")
  const sampled = lines.length <= maxLines
    ? source
    : ToolTextProjection.join([head, ...(tailLines > 0 ? [tail] : [])], "\n")
  if (Buffer.byteLength(sampled.text, "utf-8") <= maxBytes)
    return lines.length <= maxLines ? { head: sampled, tail: ToolTextProjection.literal("") } : { head, tail }
  const headBytes = Math.ceil(maxBytes / 2)
  const tailBytes = Math.floor(maxBytes / 2)
  return {
    head: ToolTextProjection.slice(sampled, 0, takePrefix(sampled.text, headBytes).length),
    tail: ToolTextProjection.slice(sampled, sampled.text.length - takeSuffix(sampled.text, tailBytes).length),
  }
}

const boundedPreview = (text: string, marker: string, maxLines: number, maxBytes: number) => {
  const markerOnly = takePrefix(marker, maxBytes).split("\n").slice(0, maxLines).join("\n")
  const markerBytes = Buffer.byteLength(marker, "utf-8")
  if (maxLines <= 4 || maxBytes <= markerBytes + 4) return ToolTextProjection.literal(markerOnly)
  const bounded = preview(text, maxLines - 4, maxBytes - markerBytes - 4)
  return ToolTextProjection.join([
    bounded.head,
    ToolTextProjection.literal(marker),
    ...(bounded.tail.text ? [bounded.tail] : []),
  ], "\n\n")
}

const lineCount = (text: string) => {
  let count = 1
  for (const char of text) if (char === "\n") count++
  return count
}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const global = yield* Global.Service
    const config = yield* Effect.serviceOption(Config.Service)
    const directory = path.join(global.data, MANAGED_DIRECTORY)
    const limits = Effect.fn("ToolOutputStore.limits")(function* () {
      if (Option.isNone(config)) return { maxLines: MAX_LINES, maxBytes: MAX_BYTES }
      const entries = yield* config.value.entries().pipe(Effect.catch(() => Effect.succeed([] as Config.Entry[])))
      const configured = Object.assign(
        {},
        ...entries.flatMap((entry) => (entry.type === "document" ? [entry.info.tool_output ?? {}] : [])),
      )
      return { maxLines: configured.max_lines ?? MAX_LINES, maxBytes: configured.max_bytes ?? MAX_BYTES }
    })

    const preferences = LeanProfilePreferences.make(fs, global)
    const lean = Effect.fn("ToolOutputStore.lean")(function* (owner: LeanProfilePreferences.Owner) {
      const root = global.data
      if (Option.isNone(config)) return { enabled: false, unavailable: "config_unavailable" as const, root }
      const configured = yield* LeanOutput.configured().pipe(Effect.provideService(Config.Service, config.value))
      const read = yield* preferences.read(owner).pipe(Effect.exit)
      if (Exit.isFailure(read)) return { enabled: false, unavailable: "preferences_unavailable" as const, root }
      const scope = read.value.scope
      if (scope.projectID !== owner.projectID || scope.directory !== owner.directory || !scope.profileID)
        return { enabled: false, unavailable: "preferences_scope_mismatch" as const, root }
      return { enabled: read.value.enabled ?? configured, items: read.value.items, profileID: scope.profileID, root }
    })

    const write = Effect.fn("ToolOutputStore.write")(function* (content: string) {
      const file = path.join(directory, `tool_${Identifier.ascending()}`)
      yield* fs.ensureDir(directory).pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))
      yield* fs
        .writeFileString(file, content, { flag: "wx" })
        .pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))
      return file
    })

    const retainedPath = (artifact: RetainedArtifact) =>
      path.dirname(artifact.path) === directory && /^tool_read_[a-f0-9]{32}$/.test(path.basename(artifact.path))

    const retain = Effect.fn("ToolOutputStore.retain")(function* (content: string, retention?: Retention) {
      if (retention) retention.artifact = undefined
      const bytes = Buffer.from(content, "utf8")
      if (bytes.length > MAX_RETAINED_BYTES)
        return yield* new StorageError({ operation: "write", cause: new Error("Retained read exceeds its byte limit") })
      const artifact: RetainedArtifact = Object.freeze({
        path: path.join(directory, "tool_read_" + randomUUID().replaceAll("-", "")),
        digest: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        length: content.length,
      })
      yield* fs.ensureDir(directory).pipe(Effect.mapError((cause) => new StorageError({ operation: "write", cause })))
      const acquired = { created: false }
      // Exclusive creation and ownership recording are inseparable. Close the descriptor before cleanup on failure.
      yield* Effect.scoped(Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
        const file = yield* fs.open(artifact.path, { flag: "wx", mode: 0o600 })
        acquired.created = true
        if (retention) retention.artifact = artifact
        if (bytes.length > 0) yield* restore(file.writeAll(bytes))
      }))).pipe(
        Effect.mapError((cause) => new StorageError({ operation: "write", cause })),
        Effect.onExit((exit) => Exit.isFailure(exit) && acquired.created
          ? fs.remove(artifact.path, { force: true }).pipe(
              Effect.tap(() => Effect.sync(() => { if (retention) retention.artifact = undefined })),
              Effect.ignore,
            ) : Effect.void),
      )
      return artifact
    })

    const load = Effect.fn("ToolOutputStore.load")(function* (artifact: RetainedArtifact) {
      if (!retainedPath(artifact) || !Number.isSafeInteger(artifact.bytes) || artifact.bytes < 0 ||
        artifact.bytes > MAX_RETAINED_BYTES || !Number.isSafeInteger(artifact.length) || artifact.length < 0 ||
        !/^[a-f0-9]{64}$/.test(artifact.digest))
        return yield* new StorageError({ operation: "verify", cause: new Error("Invalid retained read handle") })
      return yield* Effect.scoped(Effect.gen(function* () {
        const file = yield* fs.open(artifact.path, { flag: "r" })
        const stat = yield* file.stat
        if (stat.type !== "File" || Number(stat.size) !== artifact.bytes)
          return yield* new StorageError({ operation: "verify", cause: new Error("Retained read is unavailable or changed") })
        const chunks: Uint8Array[] = []
        let total = 0
        while (true) {
          const chunk = yield* file.readAlloc(Math.min(64 * 1024, artifact.bytes + 1 - total))
          if (Option.isNone(chunk)) break
          total += chunk.value.length
          if (total > artifact.bytes)
            return yield* new StorageError({ operation: "verify", cause: new Error("Retained read grew during acquisition") })
          chunks.push(chunk.value)
        }
        const bytes = Buffer.concat(chunks, total)
        if (total !== artifact.bytes || createHash("sha256").update(bytes).digest("hex") !== artifact.digest)
          return yield* new StorageError({ operation: "verify", cause: new Error("Retained read is unavailable or changed") })
        const content = yield* Effect.try({
          try: () => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes),
          catch: (cause) => new StorageError({ operation: "verify", cause }),
        })
        if (content.length !== artifact.length)
          return yield* new StorageError({ operation: "verify", cause: new Error("Retained read representation changed") })
        return content
      })).pipe(Effect.mapError((cause) => cause instanceof StorageError
        ? cause : new StorageError({ operation: "read", cause })))
    })

    const remove = Effect.fn("ToolOutputStore.remove")(function* (artifact: RetainedArtifact) {
      if (!retainedPath(artifact))
        return yield* new StorageError({ operation: "remove", cause: new Error("Invalid retained read handle") })
      yield* fs.remove(artifact.path, { force: true }).pipe(
        Effect.mapError((cause) => new StorageError({ operation: "remove", cause })),
      )
    })

    const bound = Effect.fn("ToolOutputStore.bound")(function* (input: BoundInput) {
      const outputLimits = yield* limits()
      const media = input.output.content.filter((item) => item.type === "file")
      const text = input.output.content.filter((item) => item.type === "text")
      const contextual =
        input.output.content.length === 0
          ? yield* Effect.try({
              try: () => JSON.stringify(input.output.structured, null, 2) ?? String(input.output.structured),
              catch: (cause) => new StorageError({ operation: "encode", cause }),
            })
          : text.map((item) => item.text).join("")
      if (
        lineCount(contextual) <= outputLimits.maxLines &&
        Buffer.byteLength(contextual, "utf-8") <= outputLimits.maxBytes
      )
        return {
          output: input.output,
          outputPaths: [],
        }

      const outputPath = yield* write(contextual)
      const marker = `... output truncated; full content saved to ${outputPath} ...`

      const projection = boundedPreview(contextual, marker, outputLimits.maxLines, outputLimits.maxBytes)
      const output = {
        structured: input.output.structured,
        content: [{ type: "text" as const, text: projection.text }, ...media],
      }
      ToolTextProjection.record(output, contextual, projection)
      return { output, outputPaths: [outputPath] }
    })

    const cleanup = Effect.fn("ToolOutputStore.cleanup")(function* () {
      const entries = yield* fs.readDirectory(directory).pipe(Effect.catch(() => Effect.succeed([])))
      const cutoff = Date.now() - Duration.toMillis(RETENTION)
      for (const entry of entries) {
        if (!entry.startsWith("tool_")) continue
        const file = path.join(directory, entry)
        const info = yield* fs.stat(file).pipe(Effect.catch(() => Effect.void))
        const modified = info?.mtime.pipe(
          Option.map((date) => date.getTime()),
          Option.getOrElse(() => 0),
        )
        if (modified !== undefined && modified < cutoff) yield* fs.remove(file).pipe(Effect.catch(() => Effect.void))
      }
    })

    return Service.of({ limits, lean, bound, cleanup, retain, load, remove })
  }),
)

export const node = makeLocationNode({ service: Service, layer, deps: [FSUtil.node, Global.node, Config.node] })

export const nodeWithoutConfig = makeLocationNode({ service: Service, layer, deps: [FSUtil.node, Global.node] })

/** Runs retention scanning once globally rather than once per active Location. */
export const cleanupLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* Service
    yield* store.cleanup().pipe(Effect.repeat(Schedule.spaced(Duration.hours(1))), Effect.forkScoped)
  }),
)

export const cleanupNode = makeGlobalNode({
  name: "tool-output-cleanup",
  layer: Layer.merge(layer, cleanupLayer.pipe(Layer.provide(layer))),
  deps: [FSUtil.node, Global.node],
})
