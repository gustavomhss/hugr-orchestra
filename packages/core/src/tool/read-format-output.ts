export * as ReadFormatOutput from "./read-format-output"

import { Effect, Schema } from "effect"
import type { ReadFormats } from "./read-formats"
import type { ReadReferences } from "./read-references"
import type { ReadEvidence } from "./read-evidence"
import { ReadToolFileSystem } from "./read-filesystem"

export const Page = Schema.Struct({
  type: Schema.Literal("format-page"),
  representation: Schema.String,
  content: Schema.String,
  encoding: Schema.Literal("json-fragment").pipe(Schema.optional),
  position: Schema.Number,
  end: Schema.Number,
  total: Schema.Number,
  choices: Schema.Array(Schema.Struct({ name: Schema.String, ref: Schema.String })).pipe(Schema.optional),
})

/** Adapter coordinates describe the normalized rendering. No synthetic content claims literal source bytes. */
export const render = Effect.fn("ReadFormatOutput.render")(function* (input: {
  result: ReadFormats.Result
  select?: ReadFormats.Select
  operation?: ReadReferences.FormatOperation
  limit?: number
  maximum: { maxLines: number; maxBytes: number }
  owner: ReadReferences.Owner
  references: ReadReferences.Interface
}) {
  const result = input.result
  const position = input.operation?.position ?? 0
  const limit = input.operation?.requested.limit ?? input.limit
  const requested = { offset: 1, ...(limit === undefined ? {} : { limit }), select: input.operation?.select ?? input.select }
  const source = { source: result.source, revision: result.revision, maximum: input.maximum, requested }
  // A Git selection always carries the resolved commit, even when the caller originally supplied HEAD.
  const select = result.git
    ? { git: { revision: result.git.revision, ...(result.git.path ? { path: result.git.path } : {}) } }
    : input.operation?.select ?? input.select
  const choices = input.operation?.choices ?? (yield* Effect.forEach(result.choices ?? [], (choice) =>
    Effect.gen(function* () {
      const git = "git" in choice.select
      const ref = yield* input.references.prepare(input.owner, {
        ...source, kind: "format", representation: result.representation,
        revision: git ? { kind: "unverified" } : result.revision,
        expected: git ? undefined : result.revision.digest,
        select: choice.select, position: 0,
        requested: { ...requested, select: choice.select },
      })
      return { name: choice.name, ref }
    })))
  const navigation = input.operation?.navigation ?? choices.map((choice) =>
    JSON.stringify(choice.name) + ": read(" + JSON.stringify({ ref: choice.ref }) + ")").join("\n")
  const rendering = result.content + (navigation ? "\n" + navigation : "")
  if (!Number.isSafeInteger(position) || position < 0 || position > rendering.length)
    return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource: result.source.resource, ...input.maximum })
  const fragment = yield* page(rendering, position, limit, input.maximum, result.source.resource)
  const same: ReadReferences.FormatOperation = {
    ...source, kind: "format", representation: result.representation, select,
    expected: result.revision.digest, position: fragment.end, choices, navigation,
    requested: { ...requested, select },
  }
  const nextOperation: ReadReferences.FormatOperation | undefined = fragment.end < rendering.length
    ? same
    : result.next ? {
      ...source, kind: "format", representation: result.representation,
      select: result.next, expected: result.revision.digest, position: 0,
      requested: { ...requested, select: result.next },
    } : undefined
  const next = nextOperation ? yield* input.references.prepare(input.owner, nextOperation) : undefined
  const acquisition: ReadEvidence.Acquisition = {
    ...source, representation: result.representation, content: fragment.content,
    acquired: result.acquired, units: [], more: nextOperation !== undefined,
    anchors: result.anchors,
    extraction: result.notice,
    rendering: { unit: "utf16", start: position, end: fragment.end, total: rendering.length },
    ...(result.git ? { git: result.git } : {}),
  }
  return {
    body: {
      type: "format-page" as const, representation: result.representation,
      content: fragment.content, position, end: fragment.end, total: rendering.length,
      ...(fragment.encoded ? { encoding: "json-fragment" as const } : {}),
      ...(choices.length ? { choices } : {}),
    },
    acquisition, nextOperation, next,
    encoded: fragment.encoded,
    notice: (result.git ? "Git " + result.git.kind + " at commit " + result.git.revision + "."
      : result.representation === "pdf-text" ? "Extracted PDF page text; no OCR. No text can mean scanned or blank."
      : result.representation === "sheet-cells" ? "XLSX " +
        (result.notice.includes("first-sheet preview") ? "preview " : "cells ") +
        JSON.stringify(result.anchors[0]?.label ?? "") + "–" +
        (result.anchors.at(-1)?.label.split("!").at(-1) ?? "") +
        "; formulas/cache separate; no recalculation."
      : result.representation === "csv-rows" ? "CSV data rows; header is separate; literal string values."
      : result.representation === "log-lines" ? "Literal log tail, lines " + (result.anchors[0]?.label ?? "") + "."
      : "Format outline; entries are navigation.") +
      (fragment.encoded ? " JSON fragment: decode text; concatenate." : ""),
  }
})

const page = Effect.fn("ReadFormatOutput.page")(function* (
  text: string, position: number, limit: number | undefined,
  maximum: { maxLines: number; maxBytes: number }, resource: string,
) {
  if (maximum.maxLines < 2 || maximum.maxBytes < 512)
    return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...maximum })
  const encoded = maximum.maxLines <= 2
  const byteLimit = maximum.maxBytes - Math.min(256, Math.floor(maximum.maxBytes / 2))
  const lineLimit = Math.min(limit ?? ReadToolFileSystem.MAX_READ_LINES,
    encoded ? ReadToolFileSystem.MAX_READ_LINES : maximum.maxLines - 2)
  let bytes = encoded ? Buffer.byteLength(JSON.stringify({ text: "" }), "utf8") : 0
  let length = 0
  let lines = 0
  for (const match of text.slice(position).matchAll(/\r\n|[\s\S]/gu)) {
    const character = match[0]
    const size = Buffer.byteLength(encoded ? JSON.stringify(character).slice(1, -1) : character, "utf8")
    if (bytes + size > byteLimit || lines >= lineLimit) break
    bytes += size
    length += character.length
    if (/[\r\n]/.test(character)) lines++
  }
  if (length === 0 && position < text.length)
    return yield* new ReadToolFileSystem.ReadOutputBudgetError({ resource, ...maximum })
  return { content: text.slice(position, position + length), end: position + length, encoded }
})
