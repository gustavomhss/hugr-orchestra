export * as EditSymbol from "./edit-symbol"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Schema } from "effect"
import type { ReadSymbols } from "./read-symbols"

export const Select = Schema.Struct({ symbol: Schema.String.check(Schema.isMinLength(1)) })
export const Placement = Schema.Literals(["replace", "before", "after"])
export type Placement = typeof Placement.Type

/** Plans one literal change against the same captured source used for symbol discovery. */
export const plan = Effect.fn("EditSymbol.plan")(function* (input: {
  readonly text: string
  readonly indexed: ReadSymbols.Result
  readonly symbol: string
  readonly replacement: string
  readonly placement: Placement
}) {
  if (!input.indexed.complete)
    return yield* new ToolFailure({
      message: "Cannot edit a symbol from an incomplete index (" +
        (input.indexed.reason ?? "unknown coverage") + "). Read the source and use an exact text edit.",
    })
  if (input.indexed.basis !== "tree-sitter")
    return yield* new ToolFailure({
      message: "Symbol editing requires a complete source parser for this language. LSP locations alone do not prove declaration boundaries; use an exact text edit.",
    })
  const matches = input.indexed.candidates.filter((candidate) =>
    candidate.name === input.symbol || candidate.shortName === input.symbol)
  if (matches.length !== 1)
    return yield* new ToolFailure({
      message: matches.length === 0
        ? "Symbol not found. Read the current outline before editing."
        : "Symbol is ambiguous. Use a qualified name from the current outline, or an exact text edit for overloads.",
    })
  const span = matches[0]!.span
  const boundary = (offset: number) => offset === 0 || offset === input.text.length ||
    !(input.text.charCodeAt(offset - 1) >= 0xd800 && input.text.charCodeAt(offset - 1) <= 0xdbff &&
      input.text.charCodeAt(offset) >= 0xdc00 && input.text.charCodeAt(offset) <= 0xdfff)
  if (!Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end) ||
    span.start < 0 || span.end <= span.start || span.end > input.text.length ||
    !boundary(span.start) || !boundary(span.end))
    return yield* new ToolFailure({ message: "Symbol range is invalid. Read the source and use an exact text edit." })
  const start = input.placement === "after" ? span.end : span.start
  const end = input.placement === "before" ? span.start : span.end
  const replaced = input.text.slice(0, start) + input.replacement + input.text.slice(end)
  if (replaced === input.text)
    return yield* new ToolFailure({ message: "No changes to apply: the symbol edit leaves the file unchanged." })
  return replaced
})
