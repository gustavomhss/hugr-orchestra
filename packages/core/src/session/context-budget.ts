export * as ContextBudget from "./context-budget"

import type { ToolDefinition } from "@orchestra/llm"
import type { SessionMessage } from "./message"
import { PromptEstimate } from "./prompt-estimate"

const preferredTurn = 8192
const horizon = 4

// An input target for choosing what to show, never a generation cap, grant, refusal or billed amount.
export function plan(history: readonly SessionMessage.Message[], turns: number,
  limits?: { readonly input?: number; readonly context?: number; readonly output?: number },
  persisted?: { readonly text: string; readonly spent: number; readonly unknownTurns: number }) {
  const start = history.findLastIndex((message) => message.type === "user")
  const user = history[start]
  // History after a checkpoint may no longer include its owner. Do not treat the checkpoint as a new input.
  const carried = user?.type === "user" ? undefined : persisted
  const usage = carried ? { spent: carried.spent, unknown: carried.unknownTurns } : history.slice(start + 1).reduce((sum, message) => {
    if (message.type !== "assistant") return sum
    if (!message.tokens || message.usageKnown === false) return { ...sum, unknown: sum.unknown + 1 }
    // Session usage stores non-cached input and non-reasoning output separately.
    const t = message.tokens
    const parts = [t.input, t.output, t.reasoning, t.cache.read, t.cache.write]
    const total = parts.reduce((current, part) => current + part, sum.spent)
    if (!parts.every((n) => n >= 0 && Number.isSafeInteger(n)) || !Number.isSafeInteger(total))
      return { ...sum, unknown: sum.unknown + 1 }
    return { ...sum, spent: total }
  }, { spent: 0, unknown: 0 })
  const valid = (value: number | undefined) => value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined
  const capacity = Math.min(valid(limits?.input) ?? Infinity,
    Math.max(0, (valid(limits?.context) ?? Infinity) - (valid(limits?.output) ?? 0)))
  // The planning envelope follows model capacity. It is not the R20 benchmark or a per-session spend limit.
  const envelope = Math.min(capacity, preferredTurn * horizon)
  const slots = Math.max(1, Math.min(turns, horizon))
  const reserve = slots > 1 ? Math.min(4096, Math.floor(envelope / horizon)) : 0
  const target = Math.min(capacity, Math.max(2048, Math.min(preferredTurn, Math.floor((envelope - usage.spent - reserve) / slots))))
  return {
    estimate: PromptEstimate.make(), spent: usage.spent, unknownTurns: usage.unknown, target, start,
    inputKnown: user?.type === "user" || carried !== undefined,
    skills: Math.min(700, Math.floor(target / 6)), tools: Math.min(1800, Math.floor(target / 3)),
    terms: new Set(words(user?.type === "user" ? user.text : carried?.text ?? "")),
  }
}

export type Plan = ReturnType<typeof plan>

function words(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu) ?? []
}

const commonWords = new Set(["the", "and", "for", "with", "this", "that", "tool", "please", "use", "using", "uma", "para", "com", "dos", "das", "por"])

// We rank admitted names, never interpret commands or grant access from text. Keep compound identifiers
// for exact intent; also recognize ordinary words, e.g. "sheet" in "sheet_read".
export function relevance(terms: ReadonlySet<string>, name: string, description = "") {
  const key = name.toLowerCase()
  const components = new Set((key + " " + description.toLowerCase()).match(/[\p{L}\p{N}]+/gu))
  const common = [...components].filter((word) => word.length >= 3 && !commonWords.has(word) && terms.has(word)).length
  return (terms.has(key) ? 1000 : 0) + Math.min(100, common)
}

// Host-authored dependency hints. They only order nodes already admitted for this seat, phase and scope.
const next = new Map(Object.entries({
  board_project: ["board_read"], board_issue: ["board_read"], board_read: ["board_issue", "task", "board_project"],
  task: ["bash", "maestro_request_review"], maestro_request_review: ["maestro_read_review_evidence", "maestro_record_result_decision"],
  glob: ["read"], grep: ["read"], read: ["apply_patch", "grep"], apply_patch: ["bash", "read"],
  edit: ["bash", "read"], write: ["bash", "read"], bash: ["read"], skill: ["read"],
}))

export type CatalogHint = { readonly label?: string; readonly description: string }

export function select(plan: Plan, candidates: ReadonlySet<string>, pinned: readonly string[],
  hints: { readonly recent: readonly string[]; readonly preferred: readonly string[]; readonly group?: (id: string) => string;
    readonly catalog?: (id: string) => CatalogHint | undefined },
  definition: (id: string) => ToolDefinition | undefined) {
  // An explicit open requests original schemas, even if a leaf of the index exceeds the advisory count/size.
  const chosen = new Set(pinned.filter((id) => candidates.has(id)))
  if (chosen.size >= 5) return chosen
  const costs = new Map<string, number>()
  const cost = (id: string) => {
    if (costs.has(id)) return costs.get(id)!
    const schema = definition(id)
    let size = Infinity
    if (schema) {
      try { size = plan.estimate(schema) } catch { /* Unknown size: offer only on explicit open. */ }
    }
    costs.set(id, size)
    return size
  }
  const names = [...candidates].sort()
  const matched = names.map((id) => {
    // An MCP registration's invocation ID can be opaque. Labels and descriptions from the already admitted
    // entry are lexical hints only: do not run their text, add permissions or compile every candidate's schema.
    const entry = hints.catalog?.(id)
    const identity = Math.max(relevance(plan.terms, id), entry?.label ? relevance(plan.terms, entry.label) : 0)
    const group = relevance(plan.terms, "", hints.group?.(id))
    const description = entry ? Math.min(3, relevance(plan.terms, "", entry.description)) : 0
    return { id, score: identity * 10 + 3 * group + description }
  }).filter((row) => row.score > 0).sort((a, b) => b.score - a.score).map((row) => row.id)
  const visited = new Set<string>()
  const direct = hints.recent.filter((id) => candidates.has(id)).flatMap((id) => next.get(id) ?? [id]).filter((id) => candidates.has(id))
  const targets = [...matched, ...direct]
  for (let i = 0; i < targets.length; i++) {
    const id = targets[i]!
    if (!candidates.has(id) || visited.has(id)) continue
    visited.add(id)
    targets.push(...(next.get(id) ?? []))
  }
  let left = plan.tools - [...chosen].reduce((sum, id) => sum + cost(id), 0)
  // Direct intent, successful actions and current phase precede speculative transitive prerequisites.
  for (const id of new Set([...matched, ...direct, ...hints.preferred, ...visited])) {
    if (left <= 0 || chosen.size >= 5) break
    if (!candidates.has(id) || chosen.has(id)) continue
    const size = cost(id)
    if (size > left) continue
    chosen.add(id)
    left -= size
  }
  return chosen
}

export function measure(plan: Plan, request: { readonly messages: unknown; readonly system: unknown; readonly tools: unknown }) {
  const usage = {
    "orchestra.context.target": plan.target,
    ...(plan.inputKnown ? { "orchestra.context.spent": plan.spent, "orchestra.context.usage_unknown_turns": plan.unknownTurns } : {}),
  }
  try {
    const instructions = plan.estimate(request.system)
    const tools = plan.estimate(request.tools)
    const history = plan.estimate(request.messages)
    const total = plan.estimate({ system: request.system, tools: request.tools, messages: request.messages })
    return { ...usage, "orchestra.context.instructions": instructions, "orchestra.context.tools": tools,
      "orchestra.context.history": history, "orchestra.context.estimated": total,
      "orchestra.context.excess": Math.max(0, total - plan.target) }
  } catch {
    // Opaque external-host values can be inestimable. An absent measurement must never prevent inference.
    return usage
  }
}
