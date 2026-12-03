/**
 * Model-facing V2 exact-edit leaf. Relative paths resolve within the active
 * Location. Absolute paths inside that Location are accepted, while explicit
 * absolute external paths retain mutation capability through a separate
 * external_directory approval before edit approval.
 */
export * as EditTool from "./edit"

import { ToolFailure } from "@orchestra/llm"
import { FileDiff } from "@orchestra/schema/file-diff"
import { createTwoFilesPatch, diffLines } from "diff"
import { Effect, Layer, Schema } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { FileMutation } from "../file-mutation"
import { FSUtil } from "../fs-util"
import { LocationMutation } from "../location-mutation"
import { LSP } from "../lsp"
import { PermissionV2 } from "../permission"
import { AbsolutePath } from "../schema"
import { EditSymbol } from "./edit-symbol"
import { FileReads } from "./file-reads"
import { ToolPermissionFailure } from "./permission-failure"
import { ReadSymbols } from "./read-symbols"
import { ReadToolFileSystem } from "./read-filesystem"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "edit"

const TextInput = Schema.Struct({
  path: Schema.String.annotate({
    description: "The file to edit, absolute or relative to the working directory",
  }),
  oldString: Schema.String.annotate({ description: "Exact text to replace" }),
  newString: Schema.String.annotate({ description: "Replacement text, which must differ from oldString" }),
  replaceAll: Schema.Boolean.pipe(Schema.optional).annotate({
    description: "Replace all exact occurrences of oldString (default false)",
  }),
})

export const Input = Schema.Union([
  TextInput,
  Schema.Struct({
    path: TextInput.fields.path,
    select: EditSymbol.Select.annotate({ description: "One exact or qualified symbol from a current read" }),
    newString: Schema.String.annotate({ description: "Replacement for the exact source span returned by read, or literal text to insert" }),
    placement: EditSymbol.Placement.pipe(Schema.optional).annotate({
      description: "Replace the selected source span (default), or insert literal text before/after it; include separator whitespace",
    }),
  }),
])

export const Output = Schema.Struct({
  files: Schema.Array(FileDiff.Info),
  replacements: Schema.Number,
  diagnostics: Schema.optional(Schema.String),
})
export type Output = typeof Output.Type

const normalizeLineEndings = (text: string) => text.replaceAll("\r\n", "\n")
const detectLineEnding = (text: string): "\n" | "\r\n" => (text.includes("\r\n") ? "\r\n" : "\n")
const convertToLineEnding = (text: string, ending: "\n" | "\r\n") =>
  ending === "\n" ? normalizeLineEndings(text) : normalizeLineEndings(text).replaceAll("\n", "\r\n")

const splitBom = (text: string) =>
  text.startsWith("\uFEFF") ? { bom: true, text: text.slice(1) } : { bom: false, text }
const joinBom = (text: string, bom: boolean) => (bom ? `\uFEFF${text}` : text)
const decodeUtf8 = (content: Uint8Array) => {
  const bom = content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf
  return { bom, content, text: new TextDecoder().decode(bom ? content.slice(3) : content) }
}

const countOccurrences = (content: string, search: string) => {
  if (search === "") return content.length + 1
  let count = 0
  let offset = 0
  while ((offset = content.indexOf(search, offset)) !== -1) {
    count++
    offset += search.length
  }
  return count
}

const previewLines = (value: string, prefix: "+" | "-") => {
  const lines = normalizeLineEndings(value).split("\n")
  const shown = lines.slice(0, 6).map((line) => `${prefix}${line.length > 240 ? `${line.slice(0, 240)}...` : line}`)
  if (lines.length > shown.length) shown.push(`${prefix}...`)
  return shown
}

export const toModelOutput = (output: Output, oldString: string, newString: string) =>
  [
    `Edited file successfully: ${output.files[0]?.file}`,
    `Replacements: ${output.replacements}`,
    "```diff",
    ...previewLines(oldString, "-"),
    ...previewLines(newString, "+"),
    "```",
    ...(output.diagnostics ? [output.diagnostics] : []),
  ].join("\n")

/** Deferred V2 edit behavior and UX integrations remain visible at the model-facing seam. */
// TODO: Port the legacy fuzzy correction strategies only after exact-edit behavior is established: line-trimmed matching, block-anchor fallback, indentation correction, and similarity-threshold review.
// TODO: Add formatter integration after V2 formatter runtime exists.
// TODO: Publish watcher/file-edit events after V2 watcher integration exists.
// TODO: Add snapshots / undo after design exists.

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const mutation = yield* LocationMutation.Service
    const files = yield* FileMutation.Service
    const fs = yield* FSUtil.Service
    const permission = yield* PermissionV2.Service
    const lsp = yield* LSP.Service
    const reads = yield* FileReads.Service
    const reader = yield* ReadToolFileSystem.Service
    const symbols = yield* ReadSymbols.Service

    yield* tools
      .register({
        [name]: Tool.withPermission(
          Tool.make({
            description: `Replace text in a file: \`oldString\` becomes \`newString\`.

- \`oldString\` must match the file exactly, including whitespace and indentation: copy it from a current read, with enough surrounding lines that it occurs once. One found more than once fails unless \`replaceAll\` is set, which replaces every occurrence.
- \`oldString\` cannot be empty and must differ from \`newString\`; to create a file, use \`write\`.
- The file keeps its line endings and any byte-order mark.
- A relative \`path\` resolves from the working directory; a path outside it asks the owner first.
- The result names the file and the number of replacements.
- For a source revision observed by \`read\` (including an outline) or a successful write in this Session, use \`path, select:{symbol:"Name"}, newString\` instead of \`oldString\`. The source must still match that observation. Read the selected declaration first to understand its behavior. This replaces the exact source span returned by read, including attached documentation; preserve comments you want to keep. In a multi-binding declaration the span can be only one declarator, so keep its surrounding syntax valid. Optional \`placement:"before"|"after"\` inserts literal text at its boundary; include separator whitespace. Ambiguous or incomplete symbol indexes refuse the change.`,
            input: Input,
            inputParseOptions: { onExcessProperty: "error" },
            output: Output,
            toModelOutput: ({ input, output }) => [
              { type: "text", text: "oldString" in input
                ? toModelOutput(output, input.oldString, input.newString)
                : [
                    `Edited symbol ${input.select.symbol} (${input.placement ?? "replace"}): ${output.files[0]?.file}`,
                    "Replacements: 1",
                    ...(output.diagnostics ? [output.diagnostics] : []),
                  ].join("\n") },
            ],
            execute: (input, context) => {
              const unableToEdit = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
                effect.pipe(
                  Effect.mapError((error) =>
                    error instanceof FileMutation.StaleContentError
                      ? new ToolFailure({
                          message: "File changed after permission approval. Read it again before editing.",
                        })
                      : (ToolPermissionFailure.of(error) ?? new ToolFailure({ message: `Unable to edit ${input.path}` })),
                  ),
                )

              return Effect.gen(function* () {
                const permissionSource = {
                  type: "tool" as const,
                  messageID: context.assistantMessageID,
                  callID: context.toolCallID,
                }
                if ("oldString" in input && input.oldString === input.newString) {
                  return yield* new ToolFailure({
                    message: "No changes to apply: oldString and newString are identical.",
                  })
                }
                if ("oldString" in input && input.oldString === "") {
                  return yield* new ToolFailure({
                    message: "oldString must not be empty. Use write to create or overwrite a file.",
                  })
                }

                const target = yield* unableToEdit(mutation.resolve({ path: input.path, kind: "file" }))
                const external = target.externalDirectory
                if (external) {
                  yield* unableToEdit(
                    permission.assert({
                      ...LocationMutation.externalDirectoryPermission(external),
                      sessionID: context.sessionID,
                      agent: context.agent,
                      source: permissionSource,
                    }),
                  )
                }

                if ("select" in input)
                  yield* unableToEdit(permission.assert({
                    action: "read",
                    resources: [target.resource],
                    save: ["*"],
                    sessionID: context.sessionID,
                    agent: context.agent,
                    source: permissionSource,
                  }))
                yield* unableToEdit(
                  permission.assert({
                    action: "edit",
                    resources: [target.resource],
                    save: ["*"],
                    sessionID: context.sessionID,
                    agent: context.agent,
                    source: permissionSource,
                  }),
                )
                const source = "select" in input
                  ? yield* Effect.gen(function* () {
                      const unchanged = yield* reads.unchanged(context.sessionID, target.canonical)
                      if (!unchanged)
                        return yield* new ToolFailure({
                          message: "Read the source in the current Session before editing it. No verified source observation is available.",
                        })
                      const captured = yield* reader.read(AbsolutePath.make(target.canonical), target.resource, {},
                        { maxLines: ReadToolFileSystem.MAX_READ_LINES, maxBytes: ReadToolFileSystem.MAX_READ_BYTES }, "utf8")
                        .pipe(Effect.mapError((error) => ToolPermissionFailure.of(error) ?? new ToolFailure({ message: error.message })))
                      const acquisition = ReadToolFileSystem.observation(captured)?.acquisition
                      if (!acquisition || acquisition.revision.kind !== "sha256" ||
                        acquisition.source.canonical !== target.canonical)
                        return yield* new ToolFailure({ message: "Cannot verify the symbol source. Read the current file again." })
                      const content = Buffer.from(acquisition.content, "utf8")
                      if (!unchanged(content))
                        return yield* new ToolFailure({ message: "File changed since this Session read it. Read the symbol again before editing." })
                      // Keep the BOM in the parser's text so all source offsets refer to these exact bytes.
                      return { bom: false, content, text: acquisition.content }
                    })
                  : decodeUtf8(yield* unableToEdit(fs.readFile(target.canonical)))
                const ending = detectLineEnding(source.text)
                const newString = convertToLineEnding(input.newString, ending)
                const change = "select" in input
                  ? {
                      replacements: 1,
                      replaced: yield* EditSymbol.plan({
                        text: source.text,
                        indexed: yield* symbols.inspect(target.canonical, source.text),
                        symbol: input.select.symbol,
                        replacement: newString,
                        placement: input.placement ?? "replace",
                      }),
                    }
                  : yield* Effect.gen(function* () {
                      const oldString = convertToLineEnding(input.oldString, ending)
                      const replacements = countOccurrences(source.text, oldString)
                      if (replacements === 0)
                        return yield* new ToolFailure({
                          message: "Could not find oldString in the file. It must match exactly, including whitespace and indentation.",
                        })
                      if (replacements > 1 && input.replaceAll !== true)
                        return yield* new ToolFailure({
                          message: "Found multiple exact matches for oldString. Provide more surrounding context or set replaceAll to true.",
                        })
                      // Replacement text is literal, including JavaScript replacement tokens such as $&.
                      return {
                        replacements,
                        replaced: input.replaceAll === true
                          ? source.text.replaceAll(oldString, () => newString)
                          : source.text.replace(oldString, () => newString),
                      }
                    })
                const replaced = change.replaced
                const counts = diffLines(source.text, replaced).reduce(
                  (result, item) => ({
                    additions: result.additions + (item.added ? (item.count ?? 0) : 0),
                    deletions: result.deletions + (item.removed ? (item.count ?? 0) : 0),
                  }),
                  { additions: 0, deletions: 0 },
                )
                const next = splitBom(replaced)
                const result = yield* unableToEdit(
                  files.writeIfUnchanged({
                    target,
                    expected: source.content,
                    content: joinBom(next.text, source.bom || next.bom),
                  }),
                )
                yield* reads.record(context.sessionID, target.canonical)
                yield* lsp.touchFile(target.canonical, "document")
                const diagnostics = yield* lsp.diagnostics()
                const normalized = FSUtil.normalizePath(target.canonical)
                const diagnosticReport = LSP.Diagnostic.report(target.canonical, diagnostics[normalized] ?? [])
                return {
                  files: [
                    {
                      file: result.resource,
                      patch: createTwoFilesPatch(result.resource, result.resource, source.text, replaced),
                      status: "modified" as const,
                      ...counts,
                    },
                  ],
                  replacements: change.replacements,
                  diagnostics: diagnosticReport || undefined,
                } satisfies Output
              })
            },
          }),
          "edit",
        ),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/edit",
  layer,
  deps: [
    ToolRegistry.node,
    LocationMutation.node,
    FileMutation.node,
    FSUtil.node,
    PermissionV2.node,
    LSP.node,
    FileReads.node,
    ReadToolFileSystem.node,
    ReadSymbols.node,
  ],
})
