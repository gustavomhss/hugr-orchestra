export * as SessionTrace from "./session"

const identifiers = ["session.id", "gen_ai.conversation.id", "orchestra.parent_session.id", "orchestra.agent.id",
  "gen_ai.provider.name", "gen_ai.request.model", "orchestra.engine", "orchestra.message.id",
  "orchestra.tool.name", "orchestra.tool.call_id"] as const
const numbers = ["orchestra.turn.step", "gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens",
  "orchestra.usage.reasoning_tokens", "orchestra.usage.cache_read_tokens", "orchestra.usage.cache_write_tokens",
  "orchestra.context.target", "orchestra.context.spent", "orchestra.context.usage_unknown_turns", "orchestra.context.instructions", "orchestra.context.tools",
  "orchestra.context.history", "orchestra.context.estimated", "orchestra.context.excess",
  "orchestra.context.folded", "orchestra.context.saved", "orchestra.cost.usd",
  "orchestra.frontier.issued", "orchestra.frontier.original_visible", "orchestra.frontier.projection_visible",
  "orchestra.frontier.reference_visible", "orchestra.frontier.not_visible", "orchestra.frontier.unknown",
  "orchestra.frontier.access_unavailable", "orchestra.frontier.known_masked", "orchestra.frontier.fact_bytes"] as const
const contextOperations = ["generate", "title", "compaction", "meeting"] as const
export type ContextOperation = typeof contextOperations[number]
type Key = typeof identifiers[number] | typeof numbers[number] | "orchestra.usage.known" | "orchestra.cost.source" | "orchestra.context.envelope" | "orchestra.context.operation"

/** Explicit allowlist shared by provider-turn and tool spans. Never pass prompts, paths or error messages. */
export function attributes(values: Partial<Record<Key, unknown>>) {
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => {
    if (identifiers.some((field) => field === key))
      return typeof value === "string" && /^[\w.:/@+-]{1,128}$/.test(value)
    if (numbers.some((field) => field === key))
      return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER &&
        (key === "orchestra.cost.usd" || Number.isSafeInteger(value))
    if (key === "orchestra.context.operation") return contextOperations.some((operation) => operation === value)
    if (key === "orchestra.context.envelope") return value === "core-request" || value === "host-delegation"
    if (key === "orchestra.usage.known") return typeof value === "boolean"
    return key === "orchestra.cost.source" && (value === "provider" || value === "catalog" || value === "unavailable")
  }))
}
