export * as SummarySource from "./summary-source"

import { HttpOptions, type LLMRequest } from "@orchestra/llm"
import { Cause, Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import type { AgentV2 } from "../../agent"
import type { ModelV2 } from "../../model"
import type { SessionCompaction } from "../compaction"
import type { SessionSchema } from "../schema"
import type { SessionScope } from "../scope"
import type { SessionStore } from "../store"
import { SessionRunnerModel } from "./model"

type Ended = Parameters<SessionCompaction.Interface["afterStep"]>[0]
type Dependencies = {
  readonly store: SessionStore.Interface
  readonly agents: AgentV2.Interface
  readonly models: SessionRunnerModel.Interface
  readonly engineOf: (session: SessionSchema.Info) => Effect.Effect<string | undefined, unknown>
  readonly scope: SessionScope.Scope | undefined
}

/** No resolver work unless an enabled strategy invokes current() for a qualifying native settlement. */
export function settled(session: SessionSchema.Info, agent: AgentV2.Selection, modelRef: ModelV2.Ref | undefined,
  step: Pick<Ended, "tokens" | "contextWindow"> & { readonly usageKnown: boolean; readonly finish: string },
  request: LLMRequest | undefined, dependencies: Dependencies): Ended {
  const base = { sessionID: session.id, tokens: step.tokens, model: modelRef,
    ...(step.contextWindow === undefined ? {} : { contextWindow: step.contextWindow }) }
  if (!request || !step.usageKnown || ["unknown", "error", "content-filter"].includes(step.finish)) return base
  const model = request.model
  const owner = Effect.gen(function* () {
    const fresh = yield* dependencies.store.get(session.id)
    if (!fresh || fresh.time.archived || fresh.revert || fresh.agent !== session.agent || fresh.parentID !== session.parentID ||
      fresh.projectID !== session.projectID || !isDeepStrictEqual(fresh.location, session.location) ||
      !isDeepStrictEqual(fresh.model, session.model) || !isDeepStrictEqual((yield* dependencies.store.scope(session.id))?.scope, dependencies.scope) ||
      (yield* dependencies.agents.select(fresh.agent)).id !== agent.id || (yield* dependencies.engineOf(fresh))) return
    return fresh
  })
  const current = Effect.gen(function* () {
    const fresh = yield* owner
    if (!fresh) return
    const selected = yield* dependencies.models.resolve(fresh)
    // A resolver can suspend (e.g. refreshing credentials). Recheck owner after it completes.
    if (!(yield* owner)) return
    // Match semantics and capacity, not auth or header secrets. The fresh route carries current auth and defaults;
    // the old route is never dispatched by this auxiliary operation.
    if (selected.id !== model.id || selected.provider !== model.provider ||
      !isDeepStrictEqual(SessionRunnerModel.reference(selected), modelRef) || selected.route.id !== model.route.id ||
      selected.route.protocol !== model.route.protocol || !isDeepStrictEqual(selected.route.endpoint, model.route.endpoint) ||
      !isDeepStrictEqual(selected.route.defaults.limits, model.route.defaults.limits) ||
      !isDeepStrictEqual(selected.route.defaults.generation, model.route.defaults.generation) ||
      !isDeepStrictEqual(selected.defaults?.limits, model.defaults?.limits) ||
      !isDeepStrictEqual(selected.defaults?.generation, model.defaults?.generation) ||
      !isDeepStrictEqual(selected.compatibility, model.compatibility)) return
    return { model: selected, http: HttpOptions.make({ headers: SessionRunnerModel.sessionHeaders(selected, fresh.id, fresh.parentID) }) }
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))
  return { ...base, native: { request, current } }
}
