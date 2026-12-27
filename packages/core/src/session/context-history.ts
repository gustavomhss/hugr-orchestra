export * as ContextHistory from "./context-history"

import { isDeepStrictEqual } from "node:util"
import { Context } from "effect"
import type { ContextBudget } from "./context-budget"
import type { SessionMessage } from "./message"

// Only the native skill renderer knows the boundary between authored material and sampled files.
type Page = { message: string; call: string; text: string }
type Guide = Page & { body: string }
export const Capture = Context.Reference<((guide: Guide) => void) | undefined>("orchestra/context/guide", {
  defaultValue: () => undefined,
})

const binding = (message: string, call: string) => JSON.stringify([message, call])
function remember<T>(records: Map<string, T>, key: string, value: T) {
  if (records.size >= 32 && !records.has(key)) records.delete(records.keys().next().value!)
  records.set(key, value)
}

// OpenAI Responses tags a native function call with this correlation ID. Unlike signed/replay
// data, it does not attest the result text. Preserve each envelope as-is; unknown metadata is a veto.
function opaque(metadata: NonNullable<SessionMessage.AssistantTool["provider"]>["metadata"]) {
  if (metadata === undefined) return false
  const tag = metadata.openai
  return Object.keys(metadata).length !== 1 || !tag || Object.keys(tag).length !== 1 ||
    typeof tag.itemId !== "string" || !tag.itemId
}

export function create() {
  const guides = new Map<string, Guide>()
  const pages = new Map<string, string>()
  const capture = (guide: Guide) => {
    if (!guide.body || guide.text.length > 100_000 || !guide.text.startsWith(guide.body)) return
    remember(guides, binding(guide.message, guide.call), guide)
  }
  // Only the registry's successful settlement of its own navigator supplies this receipt.
  const capturePage = (page: Page) => {
    if (!page.text || page.text.length > 32_768 || !/^[A-Za-z0-9_.:-]{1,128}$/.test(page.call)) return
    remember(pages, binding(page.message, page.call), page.text)
  }
  function project(history: readonly SessionMessage.Message[], plan: ContextBudget.Plan, seat: string) {
    const seen = new Map<string, { index: number; part: SessionMessage.AssistantTool; state: SessionMessage.ToolStateCompleted }>()
    const result = history.slice()
    if (history[plan.start]?.type !== "user") return { history: result, folded: 0, saved: 0 }
    const last = history.length - 1
    let skills = 0
    let folded = 0
    let saved = 0
    let pressure: number | undefined
    let cleanLater = 0
    let cleanSuffix = pages.size > 0
    for (let i = last; i > plan.start && i >= 0; i--) {
      const message = history[i]
      if (message.type !== "assistant" || message.error || message.agent !== seat) break
      // Only mature, uninterrupted provider turns can make an old index page stale.
      cleanSuffix = cleanSuffix && message.time.completed !== undefined &&
        (message.finish === "stop" || message.finish === "tool-calls") &&
        message.content.some((part) => part.type === "tool" || part.text !== "") &&
        message.content.every((part) => part.type !== "tool" || (part.state.status === "completed" && !part.time.pruned))
      const content = message.content.map((part) => {
        // The native projector sets provider.executed=false even for a plain local settlement.
        // Never rewrite a hosted result, provider replay metadata or an already pruned observation.
        if (part.type !== "tool" || part.provider?.executed || opaque(part.provider?.metadata) ||
          opaque(part.provider?.resultMetadata) || part.time.pruned || part.state.status !== "completed") return part
        const state = part.state
        const item = state.content[0]
        if (state.content.length !== 1 || item?.type !== "text" || state.outputPaths?.length ||
          state.attachments?.length || state.result !== undefined || state.structured.truncated ||
          Object.keys(state.metadata ?? {}).some((key) => key !== "lean")) return part
        const original = item.text
        const replace = (text: string) => {
          const gain = plan.estimate(original) - plan.estimate(text)
          if (gain <= 0) return part
          saved += gain
          folded++
          return { ...part, state: { ...state, content: [{ ...item, text }] } }
        }
        if (part.name === "discover_tools") {
          if (!cleanSuffix || cleanLater < 2 || original !== pages.get(binding(message.id, part.id)) ||
            Object.keys(state.input).length !== 1 || typeof state.input.path !== "string" ||
            state.input.path === "/history" || state.input.path === "/instructions") return part
          const { children, tools } = state.structured
          if (Object.keys(state.structured).length !== 2 ||
            !Array.isArray(children) || !children.every((entry) => typeof entry === "string") ||
            !Array.isArray(tools) || !tools.every((entry) => typeof entry === "string") ||
            JSON.stringify({ children, tools }) !== original) return part
          pressure ??= visibleTextCost(history, plan, seat)
          if (pressure - saved <= plan.target) return part
          return replace("[Earlier tool index page, call " + part.id + ". Restore the full page via discover_tools /history.]")
        }
        if (part.name === "skill") {
          const guide = guides.get(binding(message.id, part.id))
          if (!guide || guide.text !== original || state.structured.output !== original) return part
          skills += plan.estimate(original)
          if (i === last || skills <= plan.skills) return part
          return replace(guide.body + "\n[Sample file list available via discover_tools /history.]\n</skill_content>")
        }
        if (part.name !== "read" && part.name !== "grep" && part.name !== "glob") return part
        if (original.length < 512 || original.length > 262_144) return part
        const newer = seen.get(original)
        if (!newer) {
          if (seen.size < 64) seen.set(original, { index: i, part, state })
          return part
        }
        // Equal rendered lines are not proof of equal evidence (revisions, ranges, refs, etc.).
        // Host-only Lean timings may differ; each call keeps its own metadata and structured result.
        if (newer.index === i || newer.part.name !== part.name || !isDeepStrictEqual(newer.state.input, state.input) ||
          !isDeepStrictEqual(newer.state.structured, state.structured)) return part
        return replace("[Identical successful observation retained in a later call with the same arguments. Restore via discover_tools /history.]")
      })
      if (cleanSuffix) cleanLater++
      if (content.some((part, index) => part !== message.content[index])) result[i] = { ...message, content }
    }
    return { history: result, folded, saved }
  }
  const reset = () => {
    guides.clear()
    pages.clear()
  }
  return { capture, capturePage, project, reset }
}

// Conservative pressure signal: count only text the active request actually carries. Never
// charge the structured copy of the same result, attachments, or invisible host telemetry.
function visibleTextCost(history: readonly SessionMessage.Message[], plan: ContextBudget.Plan, seat: string) {
  const owner = history[plan.start]
  let cost = owner?.type === "user" ? plan.estimate(owner.text) : 0
  for (let i = history.length - 1; i > plan.start && i >= 0; i--) {
    const message = history[i]
    if (message.type !== "assistant" || message.error || message.agent !== seat) break
    for (const part of message.content) {
      if (part.type === "text") cost += plan.estimate(part.text)
      if (part.type !== "tool" || part.provider?.executed || part.time.pruned || part.state.status !== "completed") continue
      const [item] = part.state.content
      if (part.state.content.length === 1 && item?.type === "text") cost += plan.estimate(item.text)
    }
  }
  return cost
}
