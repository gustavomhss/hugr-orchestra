export * as ReadTool from "./read"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema } from "effect"
import { makeLocationNode } from "../effect/app-node"
import { FileSystem } from "../filesystem"
import { Image } from "../image"
import { LocationMutation } from "../location-mutation"
import { PermissionV2 } from "../permission"
import { ToolOutputStore } from "../tool-output-store"
import { AbsolutePath } from "../schema"
import { FileReads } from "./file-reads"
import { ToolPermissionFailure } from "./permission-failure"
import { ReadEvidence } from "./read-evidence"
import { ReadSelect } from "./read-select"
import { ReadStructure } from "./read-structure"
import { ReadSymbols } from "./read-symbols"
import { ReadReferences } from "./read-references"
import { ReadToolFileSystem } from "./read-filesystem"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "read"
const SUPPORTED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"])
const Input = Schema.Struct({
  path: Schema.String.pipe(Schema.optional),
  offset: ReadToolFileSystem.PageInput.fields.offset.annotate({
    description: "The 1-based directory entry or text line offset; use only with path",
  }),
  limit: ReadToolFileSystem.PageInput.fields.limit.annotate({
    description: "Maximum text lines, directory entries or outline entries; use only with path",
  }),
  select: ReadSelect.Input.pipe(Schema.optional).annotate({
    description: "Select one symbol, exact Markdown heading, JSON Pointer, or outline. Requires path; do not combine with offset.",
  }),
  ref: Schema.String.pipe(Schema.optional).annotate({
    description: "Copy a supplied read reference. Use ref alone; it fixes source, revision, position and maximum budget.",
  }),
})
const ReplayPage = Schema.Struct({
  type: Schema.Literal("retained-page"),
  content: Schema.String,
  encoding: Schema.Literal("json-fragment"),
  representation: Schema.String,
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
})
const Output = Schema.Union([FileSystem.Content, ReadToolFileSystem.TextPage, ReadToolFileSystem.ListPage, ReplayPage, ReadStructure.Page])
const Navigation = Schema.Struct({
  ref: Schema.String.pipe(Schema.optional),
  path: Schema.String.pipe(Schema.optional),
  offset: Schema.Number.pipe(Schema.optional),
})
const Presentation = Schema.Struct({
  body: Output,
  next: Navigation.pipe(Schema.optional),
  notice: Schema.String.pipe(Schema.optional),
  sourceName: Schema.String.pipe(Schema.optional),
})
type Presentation = typeof Presentation.Type

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const reader = yield* ReadToolFileSystem.Service
    const mutation = yield* LocationMutation.Service
    const image = yield* Image.Service
    const permission = yield* PermissionV2.Service
    const reads = yield* FileReads.Service
    const references = yield* ReadReferences.Service
    const outputs = yield* ToolOutputStore.Service
    const symbols = yield* ReadSymbols.Service

    yield* tools.register({
      [name]: Tool.make({
        description: [
          "Read a file, a structural selection, or one directory.",
          "",
          "- Path-only reads of substantial, well-structured source may return a symbol outline instead of bodies. Use offset:1 to force literal lines; explicit pagination never auto-collapses.",
          "- For a known target, add select:{symbol:\"name\"}, {heading:\"Title\"}, or {pointer:\"/key/0\"}. Headings match exact inline text. JSON Pointer uses ~0/~1 escapes; an empty pointer selects the root.",
          "- Request select:{outline:true} for bounded navigation. Ambiguities supply ready refs. Select requires a file up to 4 MB and cannot combine with offset.",
          "- Copy supplied ref alone to continue or recover. References fix source and position, recheck permissions, and fail on changed source; retained recovery preserves old content.",
          "- Offset counts 1-based text lines or directory entries. Limit bounds lines/entries; output normally fits 2000 lines and 50 KB. Follow labeled fragments and continuations.",
          "- Relative paths use the working directory; external paths ask the owner. Directories list one level.",
          "- JPEG, PNG, GIF and WebP up to 20 MB return attachments. Other binary formats and non-UTF-8 text are refused.",
          "- Receipts describe settled output, not later context presence.",
        ].join("\n"),
        input: Input,
        inputParseOptions: { onExcessProperty: "error" },
        output: Presentation,
        structured: Output,
        toStructuredOutput: ({ output }) => Schema.decodeUnknownSync(Output)(output.body),
        toModelOutput: ({ output }) => project(output).parts,
        execute: (input, context) =>
          Effect.gen(function* () {
            if ((input.path === undefined) === (input.ref === undefined) ||
              (input.ref !== undefined && (input.offset !== undefined || input.limit !== undefined || input.select !== undefined)) ||
              (input.select !== undefined && input.offset !== undefined))
              return yield* Effect.fail(new ToolFailure({
                message: 'Use path with optional offset/limit or one select, or copy a supplied ref alone. Do not combine select with offset.',
              }))
            const owner = { sessionID: context.sessionID, callID: context.toolCallID }
            const prepared = input.ref === undefined ? undefined
              : yield* references.resolve(input.ref, context.sessionID)
            const operation = prepared?.operation
            const requestedPath = operation?.source.resource ?? input.path!
            const source = {
              type: "tool" as const,
              messageID: context.assistantMessageID,
              callID: context.toolCallID,
            }
            const target = yield* mutation.resolve({ path: requestedPath, kind: "directory" })
            if (target.externalDirectory)
              yield* permission.assert({
                ...LocationMutation.externalDirectoryPermission(target.externalDirectory),
                sessionID: context.sessionID,
                agent: context.agent,
                source,
              })
            // Replays authorize the original resource before touching retained bytes.
            yield* permission.assert({
              action: name,
              resources: [target.resource],
              save: ["*"],
              sessionID: context.sessionID,
              agent: context.agent,
              source,
            })
            if (operation && (target.canonical !== operation.source.canonical || target.resource !== operation.source.resource))
              return yield* new ReadEvidence.RevisionError({ resource: operation.source.resource, reason: "source" })
            const current = yield* outputs.limits()
            const maximum = operation ? {
              maxLines: Math.min(current.maxLines, operation.maximum.maxLines),
              maxBytes: Math.min(current.maxBytes, operation.maximum.maxBytes),
            } : current
            if (operation?.kind === "retained") {
              const retained = yield* references.load(operation.artifact)
              const acquisition = yield* Effect.try({
                try: () => ReadEvidence.restore(operation.evidence, retained),
                catch: () => new ReadReferences.ReferenceError({ reason: "invalid-operation" }),
              })
              const fragment = yield* retainedFragment(retained, operation.position, operation.end, maximum, target.resource)
              const nextOperation = operation.next
              const next = fragment.end < operation.end
                ? yield* references.prepare(owner, { ...operation, position: fragment.end })
                : nextOperation ? yield* references.prepare(owner, nextOperation) : undefined
              const presentation: Presentation = {
                body: {
                  type: "retained-page",
                  content: fragment.content,
                  encoding: "json-fragment",
                  representation: operation.representation,
                  position: operation.position,
                  end: fragment.end,
                  total: operation.end,
                },
                ...(next ? { next: { ref: next } } : {}),
                notice: "Retained rendering fragment: decode text and concatenate in order.",
              }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition,
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                encoded: true,
                view: { start: operation.position, end: fragment.end },
                maximum,
                nextOperation,
                next,
              })
              return presentation
            }
            const absolute = AbsolutePath.make(target.canonical)
            const type = yield* reader.inspect(absolute)
            if (operation && type !== operation.source.kind)
              return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
            if (input.select !== undefined || operation?.kind === "span" || operation?.kind === "outline") {
              if (type !== "file")
                return yield* new ToolFailure({ message: "Structural selection requires a file. Use path alone to list a directory." })
              const content = yield* reader.read(absolute, target.resource, {}, maximum, "utf8", operation?.revision.digest)
              const observed = ReadToolFileSystem.observation(content)
              if (!("encoding" in content) || content.encoding !== "utf8" || !observed?.acquisition)
                return yield* new ReadToolFileSystem.BinaryFileError({ resource: target.resource })
              if (observed.acquisition.source.canonical !== target.canonical)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
              const selected = yield* ReadStructure.render({
                path: target.resource,
                acquisition: {
                  ...observed.acquisition,
                  source: { ...observed.acquisition.source, resource: target.resource },
                },
                select: input.select,
                operation: operation?.kind === "span" || operation?.kind === "outline" ? operation : undefined,
                limit: input.limit,
                maximum, owner, references, symbols,
              })
              yield* reads.stage({ ...owner, path: target.canonical, digest: observed.digest })
              const presentation: Presentation = {
                body: selected.body,
                notice: selected.notice,
                ...(selected.next ? { next: { ref: selected.next } } : {}),
              }
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition: selected.acquisition,
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                encoded: selected.encoded,
                view: { start: 0, end: selected.acquisition.content.length },
                maximum,
                nextOperation: selected.nextOperation,
                next: selected.next,
              })
              return presentation
            }
            const page = operation
              ? { offset: operation.offset, limit: operation.limit }
              : { offset: input.offset, limit: input.limit }
            const representation = operation?.representation
            if (operation && type === "file" && representation !== "text-lines" && representation !== "line-chunks")
              return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
            const content = type === "directory"
              ? yield* reader.list(absolute, page)
              : yield* reader.read(absolute, target.resource, page, maximum,
                representation === "text-lines" || representation === "line-chunks" ? representation : undefined, operation?.revision.digest)
            const observed = ReadToolFileSystem.observation(content)
            const acquisition = observed?.acquisition ? {
              ...observed.acquisition,
              source: { ...observed.acquisition.source, resource: target.resource },
            } : undefined
            if (acquisition && acquisition.source.canonical !== target.canonical)
              return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "source" })
            // Progressive disclosure is a payload choice, not a second tool or a hidden UI.
            // Explicit offsets/limits and continuation refs always retain the literal read contract.
            if (type === "file" && !operation && input.offset === undefined && input.limit === undefined &&
              acquisition?.representation === "utf8" && "encoding" in content && content.encoding === "utf8" &&
              /\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go)$/i.test(target.resource) &&
              acquisition.content.split(/\r\n|\r|\n/).length >= 180) {
              const indexed = yield* symbols.inspect(target.canonical, acquisition.content)
              if (indexed.complete && indexed.candidates.filter((candidate) => candidate.depth <= 1 &&
                ["function", "method", "class", "constructor"].includes(candidate.symbolKind ?? "")).length >= 3) {
                const selected = yield* ReadStructure.render({
                  path: target.resource, acquisition, select: { outline: true }, maximum,
                  owner, references, symbols, indexed,
                })
                yield* reads.stage({ ...owner, path: target.canonical, digest: observed?.digest })
                const presentation: Presentation = {
                  body: selected.body,
                  notice: selected.notice + " Automatic outline for a structured source file; " +
                    "read with offset:1 for the literal full file, or use a supplied symbol ref to expand.",
                  ...(selected.next ? { next: { ref: selected.next } } : {}),
                }
                const projected = project(presentation)
                yield* ReadEvidence.stage(owner, {
                  acquisition: selected.acquisition, projectedText: projected.text,
                  bodyStart: projected.bodyStart, encoded: selected.encoded,
                  view: { start: 0, end: selected.acquisition.content.length },
                  maximum, nextOperation: selected.nextOperation, next: selected.next,
                })
                return presentation
              }
            }
            if (operation) {
              if (!acquisition || acquisition.revision.kind !== "sha256")
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "unverified" })
              if (operation.revision.kind !== "sha256" || acquisition.revision.digest !== operation.revision.digest)
                return yield* new ReadEvidence.RevisionError({ resource: target.resource, reason: "changed" })
              if (acquisition.representation !== operation.representation)
                return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
            }
            if (type === "file" && observed)
              yield* reads.stage({ ...owner, path: target.canonical, digest: observed.digest })
            if ("encoding" in content && content.encoding === "base64") {
              if (!SUPPORTED_IMAGE_MIMES.has(content.mime))
                return yield* new ReadToolFileSystem.BinaryFileError({ resource: target.resource })
              return {
                body: yield* image.normalize(target.resource, { ...content, encoding: "base64" }).pipe(
                  Effect.catchTag("Image.ResizerUnavailableError", () => Effect.succeed(content))),
                sourceName: input.path ?? content.name,
              }
            }
            const nextOffset = "next" in content ? content.next : undefined
            const nextOperation: ReadReferences.ContinueOperation | undefined =
              nextOffset !== undefined && acquisition?.revision.kind === "sha256" ? {
                kind: "continue",
                source: acquisition.source,
                revision: acquisition.revision,
                representation: acquisition.representation,
                requested: { offset: nextOffset, limit: page.limit },
                maximum,
                offset: nextOffset,
                limit: page.limit ?? ReadToolFileSystem.MAX_READ_LINES,
              } : undefined
            const next = nextOperation ? yield* references.prepare(owner, nextOperation) : undefined
            const presentation: Presentation = {
              body: content,
              ...(next ? { next: { ref: next } } : nextOffset === undefined ? {} : {
                next: { path: input.path ?? target.resource, offset: nextOffset },
              }),
              ...(nextOffset !== undefined && acquisition?.revision.kind === "unverified"
                ? { notice: "Source revision unverified; a path continuation reads current bytes." } : {}),
            }
            if (acquisition) {
              const projected = project(presentation)
              yield* ReadEvidence.stage(owner, {
                acquisition,
                projectedText: projected.text,
                bodyStart: projected.bodyStart,
                view: { start: 0, end: acquisition.content.length },
                maximum,
                nextOperation,
                next,
              })
            }
            return presentation
          }).pipe(
            Effect.mapError((error) => {
              if (error instanceof ToolFailure) return error
              const refusal = ToolPermissionFailure.of(error)
              if (refusal) return refusal
              if (input.ref !== undefined && error instanceof ReadToolFileSystem.PathKindError)
                return new ToolFailure({ message: new ReadReferences.ReferenceError({ reason: "invalid-operation" }).message })
              const actionable =
                error instanceof ReadToolFileSystem.BinaryFileError ||
                error instanceof ReadToolFileSystem.MediaIngestLimitError ||
                error instanceof ReadToolFileSystem.ReadAcquisitionLimitError ||
                error instanceof ReadToolFileSystem.ReadOutputBudgetError ||
                error instanceof ReadToolFileSystem.ReadSelectionLimitError ||
                error instanceof ReadToolFileSystem.MalformedUtf8Error ||
                error instanceof ReadToolFileSystem.OffsetOutOfRangeError ||
                error instanceof ReadToolFileSystem.PathKindError ||
                error instanceof ReadReferences.ReferenceError ||
                error instanceof ReadEvidence.RevisionError ||
                error instanceof Image.DecodeError ||
                error instanceof Image.SizeError
              return new ToolFailure({ message: actionable ? error.message
                : input.ref !== undefined ? new ReadReferences.ReferenceError({ reason: "unavailable" }).message
                : "Unable to read " + input.path })
            }),
          ),
      }),
    }).pipe(Effect.orDie)
  }),
)

function project(presentation: typeof Presentation.Encoded) {
  const body = presentation.body
  if ("encoding" in body && body.encoding === "utf8")
    return { parts: [{ type: "text" as const, text: body.content }], text: body.content, bodyStart: 0 }
  if ("encoding" in body && body.encoding === "base64")
    return {
      parts: [
        { type: "text" as const, text: "Image read successfully" },
        { type: "file" as const, data: body.content, mime: body.mime, name: presentation.sourceName },
      ],
      text: "Image read successfully",
      bodyStart: 0,
    }
  const retained = "type" in body && body.type === "retained-page"
  const encoded = "encoding" in body && body.encoding === "json-fragment"
  const representation = !retained && "representation" in body && body.representation === "line-chunks"
    ? "JSONL source fragments: concatenate each record's decoded text in order." : ""
  const continuation = !presentation.next ? ""
    : presentation.next.ref
      ? "Continue reading: read(" + JSON.stringify({ ref: presentation.next.ref }) + ")"
      : "Continue reading source: read(" + JSON.stringify({
        path: presentation.next.path, offset: presentation.next.offset,
      }) + ")"
  const notes = [presentation.notice, representation, continuation].filter(Boolean).join(" ")
  const header = Buffer.byteLength(notes, "utf8") <= 255 ? notes
    : [presentation.notice, representation,
      "Continue reading source at offset " + presentation.next?.offset + " using the same path."].filter(Boolean).join(" ")
  const content = "entries" in body ? ReadEvidence.directoryText(body.entries)
    : encoded ? JSON.stringify({ text: body.content }) : body.content
  const text = header ? header + "\n" + content : content
  return { parts: [{ type: "text" as const, text }], text, bodyStart: header ? header.length + 1 : 0 }
}

/** JSON transport keeps CR/LF recoverable even when the current budget allows just one payload line. */
function retainedFragment(
  text: string,
  position: number,
  end: number,
  limits: { maxLines: number; maxBytes: number },
  resource: string,
) {
  return Effect.gen(function* () {
    if (limits.maxLines < 2 || limits.maxBytes < 512)
      return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...limits })
    const maximum = limits.maxBytes - Math.min(256, Math.floor(limits.maxBytes / 2))
    let bytes = Buffer.byteLength(JSON.stringify({ text: "" }), "utf8")
    let length = 0
    for (const char of text.slice(position, end)) {
      const size = Buffer.byteLength(JSON.stringify(char), "utf8") - 2
      if (bytes + size > maximum) break
      bytes += size
      length += char.length
    }
    if (length === 0 && position < end)
      return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...limits })
    return { content: text.slice(position, position + length), end: position + length }
  })
}

export const node = makeLocationNode({
  name: "tool/read",
  layer,
  deps: [
    ToolRegistry.node, ReadToolFileSystem.node, LocationMutation.node, Image.node,
    PermissionV2.node, FileReads.node, ReadReferences.node, ToolOutputStore.node, ReadSymbols.node,
  ],
})
