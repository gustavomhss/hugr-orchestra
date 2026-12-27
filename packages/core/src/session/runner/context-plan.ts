import type { LLMRequest, Model } from "@orchestra/llm"
import { Effect } from "effect"
import type { Database } from "../../database/database"
import { SessionTrace } from "../../observability/session"
import { ContextBudget } from "../context-budget"
import { SessionHistory } from "../history"
import type { SessionMessage } from "../message"
import type { SessionSchema } from "../schema"
import { WorkingMemoryView } from "../working-memory-view"

export const contextPlanForTurn = Effect.fnUntraced(function* (
  db: Database.Interface["db"], sessionID: SessionSchema.ID, history: readonly SessionMessage.Message[],
  cutoff: number | undefined, turns: number, model: Model | undefined, typedOwner?: WorkingMemoryView.Owner,
) {
  // A configured output allowance informs the input target; never write it back to generation options.
  const defaults = model?.defaults
  const route = model?.route.defaults
  // A checkpoint can remove the current user's message without ending that input's accounting.
  const persisted = cutoff !== undefined && (typedOwner || !history.some((message) => message.type === "user"))
    ? yield* SessionHistory.currentInputBudget(db, sessionID, cutoff, typedOwner) : undefined
  if (typedOwner && !persisted) return yield* Effect.die(new WorkingMemoryView.Refused("current input accounting unavailable"))
  return ContextBudget.plan(history, turns, model && {
    context: defaults?.limits?.context ?? route?.limits?.context,
    input: defaults?.limits?.input ?? route?.limits?.input,
    output: defaults?.generation?.maxTokens ?? route?.generation?.maxTokens ?? defaults?.limits?.output ?? route?.limits?.output,
  }, persisted)
})

export function annotateContextEnvelope(input: {
  readonly plan: ContextBudget.Plan
  readonly wire: LLMRequest | undefined
  readonly hosted: boolean
  readonly delegatedSystem: readonly string[]
  readonly contextText: readonly string[]
  readonly instructionFiles: readonly string[] | undefined
  readonly history: readonly SessionMessage.Message[]
  readonly tools: unknown
  readonly view?: { readonly folded: number; readonly saved: number }
}) {
  if (!input.wire && !input.hosted) return Effect.void
  // Count delegated instruction fields as handed over and logical history once: historyEntries indexes
  // the same messages. Native prompts, incremental delivery, private engine state and protocol overhead are unknown.
  return Effect.annotateCurrentSpan(SessionTrace.attributes({
    ...ContextBudget.measure(input.plan, input.wire ?? {
      system: { instructions: input.delegatedSystem, context: input.contextText, instructionFiles: input.instructionFiles },
      messages: input.history, tools: input.tools,
    }),
    "orchestra.context.envelope": input.wire ? "core-request" : "host-delegation",
    "orchestra.context.folded": input.view?.folded ?? 0, "orchestra.context.saved": input.view?.saved ?? 0,
  }))
}
