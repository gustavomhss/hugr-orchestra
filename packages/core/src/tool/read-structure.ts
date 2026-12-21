export * as ReadStructure from "./read-structure"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Schema } from "effect"
import { ReadEvidence } from "./read-evidence"
import { ReadReferences } from "./read-references"
import { ReadSelect } from "./read-select"
import type { ReadSymbols } from "./read-symbols"
import { ReadToolFileSystem } from "./read-filesystem"

const Candidate = Schema.Struct({
  name: Schema.String,
  line: Schema.Number,
  depth: Schema.Number,
  ref: Schema.String,
  kind: Schema.String.pipe(Schema.optional),
  signature: Schema.String.pipe(Schema.optional),
  signatureTruncated: Schema.Boolean.pipe(Schema.optional),
  signatureBytes: Schema.Number.pipe(Schema.optional),
  signatureUnavailable: Schema.Boolean.pipe(Schema.optional),
})
export const Page = Schema.Struct({
  type: Schema.Literal("selection-page"),
  representation: Schema.Literals(["source-span", "outline", "candidates"]),
  content: Schema.String,
  encoding: Schema.Literal("json-fragment").pipe(Schema.optional),
  start: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
  candidates: Schema.Array(Candidate).pipe(Schema.optional),
})
export type Page = typeof Page.Type

/** The caller has already authorized and captured this exact source revision. */
export const render = Effect.fn("ReadStructure.render")(function* (input: {
  readonly path: string
  readonly acquisition: ReadEvidence.Acquisition
  readonly select?: ReadSelect.Structural
  readonly operation?: ReadReferences.SpanOperation | ReadReferences.OutlineOperation
  readonly limit?: number
  readonly maximum: { readonly maxLines: number; readonly maxBytes: number }
  readonly owner: ReadReferences.Owner
  readonly references: ReadReferences.Interface
  readonly symbols: ReadSymbols.Interface
  readonly indexed?: ReadSymbols.Result
}) {
  const source = input.acquisition
  if (source.revision.kind !== "sha256")
    return yield* new ReadEvidence.RevisionError({ resource: input.path, reason: "unverified" })
  if (input.maximum.maxLines < 2 || input.maximum.maxBytes < 512)
    return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource: input.path, ...input.maximum })
  const base = {
    source: source.source,
    revision: source.revision,
    maximum: input.maximum,
    requested: input.operation?.requested ?? {
      offset: 1, ...(input.limit === undefined ? {} : { limit: input.limit }), select: input.select,
    },
  }
  const operation = input.operation ?? (yield* Effect.gen(function* () {
    const selection = input.select!
    const span = (selected: { span: { start: number; end: number } }): ReadReferences.SpanOperation => ({
      ...base, kind: "span", representation: "source-span",
      start: selected.span.start, end: selected.span.end, position: selected.span.start,
      limit: input.limit ?? ReadToolFileSystem.MAX_READ_LINES,
    })
    const outline = (
      entries: readonly ReadReferences.OutlineEntry[],
      representation: "outline" | "candidates",
      notice: string,
    ): ReadReferences.OutlineOperation => ({
      ...base, kind: "outline", representation, entries, position: 0,
      limit: Math.min(input.limit ?? 20, 20), notice,
    })
    if ("heading" in selection || "pointer" in selection) {
      const { ReadSelection } = yield* Effect.promise(() => import("./read-selection"))
      const result = ReadSelection.select(source.content, selection)
      if (result.kind === "error") return yield* new ToolFailure({ message: result.message })
      if (result.kind === "selected") return span(result)
      return outline(result.candidates, "candidates", "Ambiguous selection. Choose a supplied ref.")
    }
    const format = /\.(md|markdown|mdown|mkd)$/i.test(input.path) ? "markdown"
      : /\.json$/i.test(input.path) ? "json" : undefined
    if ("outline" in selection && format) {
      const { ReadSelection } = yield* Effect.promise(() => import("./read-selection"))
      const result = ReadSelection.outline(source.content, format)
      if (result.kind === "error") return yield* new ToolFailure({ message: result.message })
      return outline(result.candidates, "outline", "Structural outline; entries are navigation, not source content.")
    }
    const indexed = input.indexed ?? (yield* input.symbols.inspect(source.source.canonical, source.content))
    if ("outline" in selection)
      return outline(indexed.candidates, "outline",
        "Symbol headers; bodies omitted. Headers: max 512 UTF-8 bytes; cuts/unavailable marked." +
        (indexed.complete ? "" : " Partial: " + shortName(indexed.reason ?? "index unavailable", 32)))
    if (!indexed.complete)
      return yield* new ToolFailure({
        message: "Cannot prove an unambiguous symbol selection: " + (indexed.reason ?? "partial symbol index") +
          ". Read with path/offset/limit, or request select:{outline:true} for available candidates.",
      })
    const matches = indexed.candidates.filter((candidate) =>
      candidate.name === selection.symbol || candidate.shortName === selection.symbol)
    if (matches.length === 0)
      return yield* new ToolFailure({
        message: "Symbol " + JSON.stringify(selection.symbol) + " was not found. Request select:{outline:true} or read the source by lines.",
      })
    return matches.length === 1 ? span(matches[0]!)
      : outline(matches, "candidates", "Ambiguous symbol. Choose a supplied ref.")
  }))
  const bodyBytes = Math.min(ReadToolFileSystem.MAX_READ_BYTES - 512, input.maximum.maxBytes - 256)
  if (operation.kind === "span") {
    if (!validSpan(source.content, operation.start, operation.end) ||
      !validSpan(source.content, operation.position, operation.end) || operation.position < operation.start)
      return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
    const encoded = input.maximum.maxLines <= 2
    const fragment = sourceFragment(
      source.content, operation.position, operation.end,
      Math.max(1, Math.min(operation.limit, input.maximum.maxLines - 2)), bodyBytes, encoded,
    )
    if (fragment.end === operation.position && operation.position < operation.end)
      return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource: input.path, ...input.maximum })
    const nextOperation: ReadReferences.SpanOperation | undefined = fragment.end < operation.end
      ? { ...operation, position: fragment.end, maximum: input.maximum } : undefined
    const next = nextOperation ? yield* input.references.prepare(input.owner, nextOperation) : undefined
    const sourceStart = Buffer.byteLength(source.content.slice(0, operation.position), "utf8")
    const acquisition: ReadEvidence.Acquisition = {
      ...source,
      representation: "source-span",
      requested: operation.requested,
      scope: { unit: "utf16", start: operation.start, end: operation.end },
      content: fragment.content,
      units: [{
        start: 0, end: fragment.content.length,
        sourceStart, sourceEnd: sourceStart + Buffer.byteLength(fragment.content, "utf8"), atomic: false,
      }],
      more: nextOperation !== undefined,
    }
    const body: Page = {
      type: "selection-page", representation: "source-span", content: fragment.content,
      ...(encoded ? { encoding: "json-fragment" as const } : {}),
      start: operation.position, end: fragment.end, total: operation.end,
    }
    return {
      body, acquisition, nextOperation, next, encoded,
      notice: encoded ? "Selected source fragment: decode text and concatenate."
        : next ? "Literal source selection; more content follows." : "Literal source selection.",
    }
  }
  const candidates: (typeof Candidate.Type)[] = []
  const lines: string[] = []
  const count = Math.min(operation.limit, 20, Math.max(1, input.maximum.maxLines - 2))
  let bytes = 0
  let position = operation.position
  while (position < operation.entries.length && candidates.length < count) {
    const entry = operation.entries[position]!
    if (!validSpan(source.content, entry.span.start, entry.span.end))
      return yield* new ReadReferences.ReferenceError({ reason: "invalid-operation" })
    const displayed = outlineLine(entry, bodyBytes)
    if (!displayed) break
    const size = Buffer.byteLength(JSON.stringify(displayed), "utf8") + (lines.length ? 1 : 0)
    if (bytes + size > bodyBytes) break
    const ref = yield* input.references.prepare(input.owner, {
      ...base, kind: "span", representation: "source-span",
      requested: { ...operation.requested, select: entry.select },
      start: entry.span.start, end: entry.span.end, position: entry.span.start,
      limit: operation.requested.limit ?? ReadToolFileSystem.MAX_READ_LINES,
    })
    candidates.push({ ...displayed, name: entry.name, ref })
    lines.push(JSON.stringify({ ...displayed, ref }))
    bytes += size
    position++
  }
  if (position === operation.position && position < operation.entries.length)
    return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource: input.path, ...input.maximum })
  const nextOperation: ReadReferences.OutlineOperation | undefined = position < operation.entries.length
    ? { ...operation, position, maximum: input.maximum } : undefined
  const next = nextOperation ? yield* input.references.prepare(input.owner, nextOperation) : undefined
  const content = lines.join("\n") || "(no structural entries)"
  const acquisition: ReadEvidence.Acquisition = {
    ...source, representation: operation.representation, requested: operation.requested,
    content, units: [], more: nextOperation !== undefined,
  }
  const body: Page = {
    type: "selection-page", representation: operation.representation, content, candidates,
    start: operation.position, end: position, total: operation.entries.length,
  }
  return { body, acquisition, nextOperation, next, encoded: false, notice: operation.notice }
})

/** Bound the serialized row, keeping a literal Unicode prefix and an explicit cut marker instead of body text. */
function outlineLine(entry: ReadReferences.OutlineEntry, maximum: number) {
  const base = {
    name: shortName(entry.name, 64), line: entry.line, depth: entry.depth, ref: "readref_" + "0".repeat(32),
    ...(entry.symbolKind === undefined ? {} : { kind: entry.symbolKind }),
  }
  const whole = {
    ...base,
    ...(entry.signature === undefined
      ? entry.symbolKind === undefined ? {} : { signatureUnavailable: true }
      : {
        signature: entry.signature,
        ...(entry.signatureTruncated ? {
          signatureTruncated: true,
          signatureBytes: entry.signatureBytes ?? Buffer.byteLength(entry.signature, "utf8"),
        } : {}),
      }),
  }
  if (Buffer.byteLength(JSON.stringify(whole), "utf8") <= maximum) return whole
  if (entry.signature === undefined) return undefined
  const shortened = {
    ...base, signature: "", signatureTruncated: true,
    signatureBytes: entry.signatureBytes ?? Buffer.byteLength(entry.signature, "utf8"),
  }
  let bytes = Buffer.byteLength(JSON.stringify(shortened), "utf8")
  if (bytes > maximum) return undefined
  let length = 0
  for (const character of entry.signature) {
    const size = Buffer.byteLength(JSON.stringify(character), "utf8") - 2
    if (bytes + size > maximum) break
    bytes += size
    length += character.length
  }
  return { ...shortened, signature: entry.signature.slice(0, length) }
}

function validSpan(text: string, start: number, end: number) {
  const boundary = (position: number) => position <= 0 || position >= text.length ||
    !(text.charCodeAt(position - 1) >= 0xd800 && text.charCodeAt(position - 1) <= 0xdbff &&
      text.charCodeAt(position) >= 0xdc00 && text.charCodeAt(position) <= 0xdfff)
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= 0 && start <= end && end <= text.length && boundary(start) && boundary(end)
}

function sourceFragment(text: string, start: number, end: number, lines: number, maximum: number, encoded: boolean) {
  let bytes = encoded ? Buffer.byteLength(JSON.stringify({ text: "" }), "utf8") : 0
  let length = 0
  let count = 0
  while (start + length < end) {
    const position = start + length
    // Keep CRLF together; Markdown and LSP also recognize standalone CR as a line ending.
    const character = text[position] === "\r" && text[position + 1] === "\n" && position + 1 < end
      ? "\r\n" : String.fromCodePoint(text.codePointAt(position)!)
    const size = encoded ? Buffer.byteLength(JSON.stringify(character), "utf8") - 2
      : Buffer.byteLength(character, "utf8")
    if (bytes + size > maximum) break
    bytes += size
    length += character.length
    if ((character === "\n" || character === "\r" || character === "\r\n") && ++count >= lines) break
  }
  return { content: text.slice(start, start + length), end: start + length }
}

/** Truncate labels only; the supplied ref always selects the full original span. */
function shortName(text: string, maximum: number) {
  if (Buffer.byteLength(JSON.stringify(text), "utf8") <= maximum) return text
  let result = ""
  let bytes = 5
  for (const character of text) {
    const size = Buffer.byteLength(JSON.stringify(character), "utf8") - 2
    if (bytes + size > maximum) break
    bytes += size
    result += character
  }
  return result + "…"
}
