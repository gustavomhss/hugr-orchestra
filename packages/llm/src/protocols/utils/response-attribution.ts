import { Schema } from "effect"
import type { TokenComponent } from "@orchestra/schema/llm"

const counters = Schema.Record(Schema.String, Schema.Struct({
  input_tokens: Schema.Int,
  output_tokens: Schema.Int,
  cached_tokens: Schema.Int,
  cache_write_tokens: Schema.Int,
}))
const valid = Schema.is(Schema.Struct({
  items: Schema.optional(counters),
  request_fields: Schema.optional(counters),
}))

// Item IDs distinguish messages, reasoning and function traffic, but cannot reliably
// identify the seat or separate every function result from its call.
function item(id: string): TokenComponent["component"] {
  if (id.startsWith("msg_")) return "messages"
  if (id.startsWith("rs_")) return "reasoning"
  if (id.startsWith("fc_") || id.startsWith("fco_")) return "functionItems"
  return "other"
}

const keys = ["input", "output", "cacheRead", "cacheWrite"] as const
function consistent(row: TokenComponent) {
  return keys.every((key) => Number.isSafeInteger(row[key]) && row[key] >= 0)
    && row.cacheRead + row.cacheWrite <= row.input
}

/** Keep only bounded aggregates. Nested content repeats item totals, so never recurse. */
export function responseAttribution(
  raw: unknown, input?: number, output?: number, cacheRead?: number, cacheWrite?: number,
): TokenComponent[] | undefined {
  if (!valid(raw) || input === undefined || output === undefined || cacheRead === undefined || cacheWrite === undefined)
    return
  const rest = { component: "unattributed" as const, input, output, cacheRead, cacheWrite }
  if (!consistent(rest)) return
  const groups = new Map<TokenComponent["component"], TokenComponent>()
  for (const source of ["items", "request_fields"] as const) {
    for (const [id, counts] of Object.entries(raw[source] ?? {})) {
      const component = source === "items" ? item(id) : id === "tools" || id === "instructions" ? id : "other"
      const row = { component, input: counts.input_tokens, output: counts.output_tokens,
        cacheRead: counts.cached_tokens, cacheWrite: counts.cache_write_tokens }
      if (!consistent(row)) return
      const previous = groups.get(component)
      for (const key of keys) {
        rest[key] -= row[key]
        row[key] += previous?.[key] ?? 0
      }
      if (!consistent(rest)) return
      groups.set(component, row)
    }
  }
  if (!groups.size) return
  if (rest.input || rest.output) groups.set(rest.component, rest)
  return [...groups.values()]
}
