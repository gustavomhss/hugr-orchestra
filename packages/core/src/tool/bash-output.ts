export * as BashOutput from "./bash-output"

import { Schema } from "effect"

// One canonical lowering for the built-in Bash producer and the offline runner fixture.
export const StructuredOutput = Schema.Struct({
  exit: Schema.Number.pipe(Schema.optional),
  truncated: Schema.Boolean,
  timeout: Schema.Boolean.pipe(Schema.optional),
})

export const Output = Schema.Struct({
  ...StructuredOutput.fields,
  output: Schema.String,
  warnings: Schema.Array(Schema.String).pipe(Schema.optional),
  processID: Schema.String.pipe(Schema.optional),
})

export type Output = typeof Output.Type

const presentation = (output: Pick<Output, "exit" | "timeout" | "warnings">) => {
  const warnings = output.warnings?.length
    ? `\n\nWarnings:\n${output.warnings.map((warning) => `- ${warning}`).join("\n")}`
    : ""
  if (output.timeout) return `${warnings.trimStart()}${warnings ? "\n\n" : ""}Command timed out before completion.`
  return `${warnings.trimStart()}${warnings ? "\n\n" : ""}Command exited with code ${output.exit}.`
}

export const structured = (output: Output) => ({
  truncated: output.truncated,
  ...(output.exit === undefined ? {} : { exit: output.exit }),
  ...(output.timeout === undefined ? {} : { timeout: output.timeout }),
})

export const content = (output: Output) => [
  { type: "text" as const, text: output.output },
  { type: "text" as const, text: presentation(output) },
]

/** The known foreground-success presentation has exactly two blocks. Warnings or any other unknown tail
 * are deliberately ineligible: Bash's structured state does not preserve their source for revalidation.
 * This recognizes a lowered representation, NOT registration custody, execution authority or an oracle. */
export function combinedCapture(
  state: Readonly<Record<string, unknown>>,
  blocks: readonly { readonly type: string; readonly text?: string }[],
) {
  if (Object.keys(state).some((key) => key !== "exit" && key !== "truncated" && key !== "timeout") ||
    state.exit !== 0 || state.truncated !== false || (state.timeout !== undefined && state.timeout !== false)) return
  const [capture, footer] = blocks
  if (blocks.length !== 2 || capture?.type !== "text" || typeof capture.text !== "string" ||
    footer?.type !== "text" || footer.text !== presentation({ exit: 0, timeout: false })) return
  return capture.text
}
