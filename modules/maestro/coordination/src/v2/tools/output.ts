export * as MaestroToolOutput from "./output"

import { Schema } from "effect"

export type Result<A> = { readonly record: A; readonly text: string }

// Native tools retain confirmed facts separately from their model-facing text. The wrapper is
// internal to execution: only `record` is persisted as structured output, without another text copy.
export function projection<A>(structured: Schema.Codec<A, A>) {
  return {
    output: Schema.Struct({ record: structured, text: Schema.String }),
    structured,
    toStructuredOutput: ({ output }: { readonly output: Result<A> }) => output.record,
    toModelOutput: ({ output }: { readonly output: Result<A> }) => [{ type: "text" as const, text: output.text }],
  }
}
