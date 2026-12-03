export * as ToolSafetyOutput from "./tool-safety-output"

import type { ToolOutput } from "@orchestra/llm"
import { ToolTextProjection } from "./tool/text-projection"

/** Native producer metadata determines process failure; a successful Effect alone does not. */
export function outcome(output: ToolOutput | undefined): "success" | "failure" | "cancelled" {
  const structured = output?.structured
  if (!structured || typeof structured !== "object") return "success"
  if ("cancelled" in structured && structured.cancelled === true) return "cancelled"
  if ("timeout" in structured && structured.timeout === true) return "failure"
  if ("exit" in structured && typeof structured.exit === "number" && structured.exit !== 0) return "failure"
  if ("exitCode" in structured && typeof structured.exitCode === "number" && structured.exitCode !== 0) return "failure"
  return "success"
}

/** Called only after existing output storage reports actual overflow; no second artifact or transcript ledger. */
export function nudge(
  output: ToolOutput,
  paths: readonly string[],
  limits: { maxBytes: number; maxLines: number },
  recoveryHint?: string,
): ToolOutput {
  if (!paths.length) return output
  const first = output.content.find((part) => part.type === "text")
  if (!first || first.type !== "text") return output
  const hint = prefix(recoveryHint ?? `Context pressure: ${limits.maxBytes}-byte/${limits.maxLines}-line tool budget exceeded. Read bounded slices from ${paths[0]}; use existing Session compaction, not full transcript dumps.`, limits.maxBytes)
  const captured = ToolTextProjection.capture(output)
  const source = captured?.source ?? ToolTextProjection.aggregate(output)
  const projection = captured?.projection ?? ToolTextProjection.identity(source)
  const selected = limits.maxLines <= 3 || Buffer.byteLength(hint) + 2 >= limits.maxBytes
    ? ToolTextProjection.literal(hint)
    : ToolTextProjection.join([
        ToolTextProjection.literal(hint),
        fit(ToolTextProjection.slice(projection, 0, first.text.length),
          limits.maxLines - 3, limits.maxBytes - Buffer.byteLength(hint) - 2),
      ], "\n\n")
  const result = { ...output, content: output.content.map((part) => part === first ? { ...part, text: selected.text } : part) }
  ToolTextProjection.record(result, source, ToolTextProjection.join([
    selected,
    ToolTextProjection.slice(projection, first.text.length),
  ]))
  return result
}

/**
 * The bounded text already keeps its start and its end; making room for the hint must not turn that back into a start
 * only, since the error a command prints last is what the model needs. One line of the budget is the joiner of the two
 * halves when the bytes have to be cut.
 */
function fit(projection: ToolTextProjection.Projection, maxLines: number, maxBytes: number) {
  const text = projection.text
  const lines = text.split("\n")
  const head = lines.slice(0, Math.ceil(maxLines / 2)).join("\n")
  const tailLines = Math.floor(maxLines / 2)
  const tail = lines.slice(lines.length - tailLines).join("\n")
  const sampled = lines.length <= maxLines
    ? projection
    : ToolTextProjection.join([
        ToolTextProjection.slice(projection, 0, head.length),
        ...(tailLines > 0 ? [ToolTextProjection.slice(projection, text.length - tail.length)] : []),
      ], "\n")
  if (Buffer.byteLength(sampled.text) <= maxBytes) return sampled
  return ToolTextProjection.join([
    ToolTextProjection.slice(sampled, 0, prefix(sampled.text, Math.ceil(maxBytes / 2)).length),
    ToolTextProjection.slice(sampled, sampled.text.length - suffix(sampled.text, Math.floor(maxBytes / 2) - 1).length),
  ], "\n")
}

function prefix(text: string, budget: number) {
  const result = { text: "", bytes: 0 }
  for (const char of text) {
    const bytes = Buffer.byteLength(char)
    if (result.bytes + bytes > budget) break
    result.bytes += bytes
    result.text += char
  }
  return result.text
}

function suffix(text: string, budget: number) {
  const result = { chars: [] as string[], bytes: 0 }
  for (const char of Array.from(text).toReversed()) {
    const bytes = Buffer.byteLength(char)
    if (result.bytes + bytes > budget) break
    result.bytes += bytes
    result.chars.push(char)
  }
  return result.chars.toReversed().join("")
}
