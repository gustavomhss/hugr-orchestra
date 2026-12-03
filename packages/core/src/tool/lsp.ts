export * as LspTool from "./lsp"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema } from "effect"
import { fileURLToPath } from "url"
import { makeLocationNode } from "../effect/app-node"
import { Location } from "../location"
import { LocationMutation } from "../location-mutation"
import { LSP } from "../lsp"
import { PermissionV2 } from "../permission"
import { AbsolutePath, PositiveInt } from "../schema"
import { ToolSafety } from "../tool-safety"
import { ToolPermissionFailure } from "./permission-failure"
import { ReadToolFileSystem } from "./read-filesystem"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "lsp"
export const Input = Schema.Struct({
  operation: Schema.Literals(["definition", "references", "implementation", "callers", "callees"]),
  path: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(8192)),
  line: PositiveInt.annotate({ description: "1-based source line" }),
  character: PositiveInt.annotate({ description: "1-based UTF-16 character in the source line" }),
  limit: PositiveInt.check(Schema.isLessThanOrEqualTo(200)).pipe(Schema.optional),
})
export type Input = typeof Input.Type

const Position = Schema.Struct({ line: PositiveInt, character: PositiveInt })
const Destination = Schema.Struct({ path: Schema.String, start: Position, end: Position })
export const Output = Schema.Struct({
  operation: Input.fields.operation,
  source: Schema.Struct({ path: Schema.String, revision: Schema.String, line: PositiveInt, character: PositiveInt }),
  status: Schema.Literals(["ok", "partial", "unsupported", "unavailable", "timeout"]),
  locations: Schema.Array(Destination),
  filtered: Schema.Boolean,
  truncated: Schema.Boolean,
})
export type Output = typeof Output.Type

export function toModelOutput(output: Output) {
  return [
    `LSP ${output.operation}: ${output.status}`,
    JSON.stringify({ source: output.source }),
    ...output.locations.map((item) => JSON.stringify(item)),
    ...(output.status === "ok" && !output.locations.length ? ["The responding language server returned no locations."] : []),
    ...(output.status === "unsupported" ? ["The language server does not advertise this operation or compatible source synchronization."] : []),
    ...(output.status === "unavailable" ? ["No usable language-server response. Use read/grep or retry when the server is ready."] : []),
    ...(output.status === "timeout" ? ["The language-server request timed out. Use read/grep or retry."] : []),
    ...(output.filtered ? ["Some results were omitted because their paths or permissions could not be verified."] : []),
    ...(output.truncated ? ["Results are limited; raise limit up to 200 or narrow the source position."] : []),
    ...(output.status === "partial" ? ["This is a partial result; it does not establish absence of other locations."] : []),
    "Coordinates are 1-based UTF-16. Results describe live server state, not an immutable project snapshot; read a target before editing it.",
  ].join("\n")
}

const layer = Layer.effectDiscard(Effect.gen(function* () {
  const tools = yield* Tools.Service
  const mutation = yield* LocationMutation.Service
  const reader = yield* ReadToolFileSystem.Service
  const permission = yield* PermissionV2.Service
  const lsp = yield* LSP.Service
  const safety = yield* ToolSafety.Service
  const placement = yield* Location.Service

  yield* tools.register({
    [name]: Tool.make({
      description: [
        "Navigate live code with a language server: definition, references, implementation, callers or callees.",
        "Give path and the 1-based line/character of the symbol; character counts UTF-16 units. limit defaults to 50, maximum 200.",
        "This explicit request may start the configured language server. Results contain authorized file locations, not source bodies; use read to open them.",
        "Unsupported, unavailable and timed-out requests are distinct from a successful empty response. For a file outline or a known symbol body, use read with select.",
      ].join(" "),
      input: Input,
      inputParseOptions: { onExcessProperty: "error" },
      output: Output,
      toModelOutput: ({ output }) => [{ type: "text", text: toModelOutput(output) }],
      execute: (input, context) => Effect.gen(function* () {
        const source = { type: "tool" as const, messageID: context.assistantMessageID, callID: context.toolCallID }
        const target = yield* mutation.resolve({ path: input.path, kind: "file" })
        const authority = { sessionID: context.sessionID, agent: context.agent, source }
        if (target.externalDirectory)
          yield* permission.assert({ ...LocationMutation.externalDirectoryPermission(target.externalDirectory), ...authority })
        yield* permission.assert({ action: name, resources: [target.resource], save: ["*"], ...authority })
        yield* permission.assert({ action: "read", resources: [target.resource], save: ["*"], ...authority })

        // The ordinary bounded reader owns UTF-8 validation, acquisition limits and credential-output inspection.
        const content = yield* reader.read(AbsolutePath.make(target.canonical), target.resource, {}, undefined, "utf8")
        const observed = ReadToolFileSystem.observation(content)
        if (!("encoding" in content) || content.encoding !== "utf8" || !observed?.digest ||
          observed.acquisition?.source.canonical !== target.canonical)
          return yield* new ToolFailure({ message: "LSP navigation requires one verified UTF-8 source file up to 4 MiB." })
        const text = observed.acquisition.content
        const row = text.split(/\r\n|\r|\n/)[input.line - 1]
        const character = input.character - 1
        if (row === undefined || character > row.length ||
          (character > 0 && character < row.length && row.charCodeAt(character - 1) >= 0xd800 &&
            row.charCodeAt(character - 1) <= 0xdbff && row.charCodeAt(character) >= 0xdc00 && row.charCodeAt(character) <= 0xdfff))
          return yield* new ToolFailure({ message: "The LSP source position is outside the captured text or splits a UTF-16 surrogate pair." })

        const responses = yield* lsp.navigate({
          path: target.canonical, text, operation: input.operation,
          line: input.line - 1, character,
        })
        const successful = responses.filter((response) => response.status === "ok")
        const locations: Output["locations"][number][] = []
        const seen = new Set<string>()
        let filtered = false
        let truncated = successful.some((response) => response.truncated)
        let invalid = false
        let inspected = 0
        for (const response of successful) {
          const entries = response.result === null ? [] : Array.isArray(response.result) ? response.result : [response.result]
          for (const entry of entries) {
            if (++inspected > 1000 || locations.length >= (input.limit ?? 50)) {
              truncated = true
              break
            }
            const found = destination(input.operation, entry)
            if (!found) {
              invalid = true
              continue
            }
            const path = localPath(found.uri)
            if (!path) {
              filtered = true
              continue
            }
            const resolved = yield* mutation.resolve({ path, kind: "file" }).pipe(Effect.orElseSucceed(() => undefined))
            if (!resolved) {
              filtered = true
              continue
            }
            const readable = yield* safety.readPath({
              path: resolved.canonical, directory: placement.directory, projectID: placement.project.id,
            }).pipe(Effect.as(true), Effect.catchTag("ToolSafety.Denied", () => Effect.succeed(false)))
            if (!readable) {
              filtered = true
              continue
            }
            if (resolved.canonical !== target.canonical) {
              if (resolved.externalDirectory && (yield* permission.evaluate({
                ...LocationMutation.externalDirectoryPermission(resolved.externalDirectory), ...authority,
              })) !== "allow") {
                filtered = true
                continue
              }
              if ((yield* permission.evaluate({ action: "read", resources: [resolved.resource], save: ["*"], ...authority })) !== "allow") {
                filtered = true
                continue
              }
            }
            const location = {
              path: resolved.resource,
              start: { line: found.start.line + 1, character: found.start.character + 1 },
              end: { line: found.end.line + 1, character: found.end.character + 1 },
            }
            const key = JSON.stringify(location)
            if (seen.has(key)) continue
            seen.add(key)
            locations.push(location)
          }
        }
        const status = successful.length
          ? filtered || truncated || invalid || responses.some((response) => response.status === "timeout" || response.status === "unavailable")
            ? "partial" : "ok"
          : responses.length && responses.every((response) => response.status === "unsupported") ? "unsupported"
            : responses.length && responses.every((response) => response.status === "timeout") ? "timeout" : "unavailable"
        return {
          operation: input.operation,
          source: { path: target.resource, revision: observed.digest, line: input.line, character: input.character },
          status, locations, filtered, truncated,
        } satisfies Output
      }).pipe(Effect.mapError((error) => error instanceof ToolFailure ? error :
        ToolPermissionFailure.of(error) ?? new ToolFailure({
          message: error instanceof Error ? error.message : "Unable to navigate the authorized source file.", error,
        }))),
    }),
  }).pipe(Effect.orDie)
}))

export const node = makeLocationNode({
  name: "tool/lsp", layer,
  deps: [ToolRegistry.node, LocationMutation.node, ReadToolFileSystem.node, PermissionV2.node, LSP.node, ToolSafety.node, Location.node],
})

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function position(value: unknown) {
  const point = record(value)
  if (!point || typeof point.line !== "number" || typeof point.character !== "number" ||
    !Number.isSafeInteger(point.line + 1) || !Number.isSafeInteger(point.character + 1) || point.line < 0 || point.character < 0) return
  return { line: point.line, character: point.character }
}

function destination(operation: Input["operation"], value: unknown) {
  const entry = record(value)
  const item = operation === "callers" ? record(entry?.from) : operation === "callees" ? record(entry?.to) : entry
  if (!item) return
  const uri = item.targetUri ?? item.uri
  const range = record(item.targetSelectionRange ?? item.selectionRange ?? item.range)
  const start = position(range?.start)
  const end = position(range?.end)
  if (typeof uri !== "string" || uri.length > 8192 || !start || !end ||
    end.line < start.line || (end.line === start.line && end.character < start.character)) return
  return { uri, start, end }
}

function localPath(uri: string) {
  // Language-server responses are untrusted. Never turn arbitrary URI schemes or remote file hosts into reads.
  try {
    const url = new URL(uri)
    if (url.protocol !== "file:" || (url.hostname !== "" && url.hostname !== "localhost") || url.search || url.hash) return
    const path = fileURLToPath(url)
    return path.includes("\0") ? undefined : path
  } catch {
    return undefined
  }
}
