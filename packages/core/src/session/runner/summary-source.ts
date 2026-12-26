export * as SummarySource from "./summary-source"

import { HttpOptions, type LLMRequest } from "@orchestra/llm"
import { Cause, Effect } from "effect"
import { sql } from "drizzle-orm"
import type { Database } from "../../database/database"
import { PermissionV2 } from "../../permission"
import type { Policy } from "../../policy"
import type { ToolRegistry } from "../../tool/registry"
import { ToolDiscovery } from "../../tool/discovery"
import { WorkingMemoryView } from "../working-memory-view"
import { WorkingMemoryTurn } from "./working-memory"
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
  request: LLMRequest | undefined, dependencies: Dependencies, maintenance?: SessionCompaction.NativeMaintenance): Ended {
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
  return { ...base, native: { request, current, maintenance } }
}


type NativeDependencies = Omit<Dependencies, "engineOf" | "scope"> & {
  readonly db: Database.Interface["db"]
  readonly permissions: PermissionV2.Interface
  readonly registry: ToolRegistry.Interface
  readonly policy: Policy.Interface
  readonly eligible: (session: SessionSchema.Info) => Effect.Effect<boolean>
}
type NativeInput = {
  readonly session: SessionSchema.Info
  readonly agent: AgentV2.Selection
  readonly model: LLMRequest["model"]
  readonly rules: PermissionV2.Ruleset
  readonly recallRegistration: object | undefined
  readonly materialized: ToolRegistry.Materialization | undefined
  readonly browse: boolean
  readonly active: boolean
  readonly attemptID?: string
}
const caught = <A, E>(effect: Effect.Effect<A,E>) => effect.pipe(
  Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))

/** Native capability from the actual selected seat, materialization and
 * promoted physical owner. The closure resolves only fresh routes; no
 * authorizing prompt, history scan, provider or archive is used. */
export const native = Effect.fnUntraced(function* (input: NativeInput, dependencies: NativeDependencies) {
  const { session, agent, model, rules, recallRegistration, materialized, browse, active } = input
  if (!recallRegistration) return
  const { db, store, agents, models, permissions, registry, policy } = dependencies
  // Catalog.finalize removes providers on this exact provider.use policy.
  // Actual native resolver references are catalog IDs; an embedded native
  // route without a reference uses its actual provider ID.
  const providerID = SessionRunnerModel.reference(model)?.providerID ?? model.provider
  const providerCurrent = policy.evaluate("provider.use", providerID, "allow").pipe(Effect.map((value) => value === "allow"))
  const agentSnapshot = JSON.stringify({ info: agent.info, instructions: agent.instructions, rules })
  const reach = yield* caught(WorkingMemoryTurn.reachable({ session, agent, rules, permissions, registry },
    recallRegistration, materialized, browse, active))
  if (!reach) return
  const currentInput = yield* caught(db.transaction((tx) => WorkingMemoryView.currentOwner(tx, session.id)))
  if (!currentInput) return
  const sameAttempt = Effect.fnUntraced(function* (tx: Database.Query) {
    const actual = yield* tx.get<{ id: string | null; bound: number; phase: string | null; terminal: number | null; nextTerminal: number | null }>(sql`
      select case when length(cast(a.id as blob)) <= 160 then a.id end as id,
        case when s.attempt_id is null then 0 else 1 end as bound,
        case when a.phase in ('preparing','dispatching','settled','resolved','held') then a.phase end as phase,
        case when typeof(a.terminal) = 'integer' and a.terminal in (0,1) then a.terminal end as terminal,
        case when typeof(s.next_terminal) = 'integer' and s.next_terminal in (0,1) then s.next_terminal end as nextTerminal
      from session_execution_state s left join session_execution_attempt a on a.id = s.attempt_id and a.session_id = s.session_id
      where s.session_id = ${session.id}`).pipe(Effect.orDie)
    if (!actual) return input.attemptID === undefined
    if (actual.nextTerminal !== 0) return false
    if (actual.bound === 0) return input.attemptID === undefined
    if (actual.bound !== 1 || actual.id === null || actual.terminal !== 0) return false
    return input.attemptID === undefined ? actual.phase === "settled" || actual.phase === "resolved"
      : actual.id === input.attemptID && (actual.phase === "preparing" || actual.phase === "dispatching" || actual.phase === "settled")
  })
  const liveOwner = Effect.gen(function* () {
    const fresh = yield* store.get(session.id)
    if (!fresh || fresh.time.archived || fresh.revert || fresh.agent !== session.agent || fresh.parentID !== session.parentID ||
      fresh.projectID !== session.projectID || !isDeepStrictEqual(fresh.location, session.location) ||
      !isDeepStrictEqual(fresh.model, session.model) || !isDeepStrictEqual(fresh.subagentModels, session.subagentModels) ||
      (yield* store.scope(session.id)) !== undefined || !(yield* dependencies.eligible(fresh))) return
    const selectedAgent = yield* agents.select(fresh.agent)
    const liveRules = [...(selectedAgent.info?.permissions.map((rule) => ({ ...rule })) ?? []), ...(yield* store.permissions(session.id))]
    if (selectedAgent.id !== agent.id ||
      JSON.stringify({ info: selectedAgent.info, instructions: selectedAgent.instructions, rules: liveRules }) !== agentSnapshot) return
    const liveReach = yield* WorkingMemoryTurn.reachable({ session: fresh, agent: selectedAgent, rules: liveRules, permissions, registry },
      recallRegistration, materialized, browse, active)
    const physical = yield* db.transaction((tx) => Effect.gen(function* () {
      return isDeepStrictEqual(yield* WorkingMemoryView.currentOwner(tx, session.id), currentInput) && (yield* sameAttempt(tx))
    })).pipe(Effect.catchTag("SqlError", Effect.die))
    if (!liveReach || liveReach.registration !== reach.registration || liveReach.navigator !== reach.navigator ||
      !physical || registry.currentRegistrationIdentity("context_recall") !== recallRegistration ||
      reach.navigator && registry.currentRegistrationIdentity(ToolDiscovery.name) !== undefined) return
    return fresh
  })
  // Credentials and route/model HTTP headers can legitimately rotate.
  // Match semantics/capacity and transport, then dispatch the newly selected
  // route, never a copied old credential or old request.
  const semanticDefaults = (value: LLMRequest["model"]["defaults"] | LLMRequest["model"]["route"]["defaults"]) => ({
    limits: value?.limits, generation: value?.generation, providerOptions: value?.providerOptions,
    body: value?.http?.body, query: value?.http?.query,
  })
  const compatible = (current: LLMRequest["model"]) =>
    current.id === model.id && current.provider === model.provider &&
    isDeepStrictEqual(SessionRunnerModel.reference(current), SessionRunnerModel.reference(model)) &&
    current.route.id === model.route.id && current.route.protocol === model.route.protocol &&
    current.route.transport.id === model.route.transport.id &&
    isDeepStrictEqual(current.route.endpoint, model.route.endpoint) &&
    isDeepStrictEqual(semanticDefaults(current.route.defaults), semanticDefaults(model.route.defaults)) &&
    isDeepStrictEqual(semanticDefaults(current.defaults), semanticDefaults(model.defaults)) &&
    isDeepStrictEqual(current.compatibility, model.compatibility)
  const current = caught(Effect.gen(function* () {
    const initial = yield* liveOwner
    if (!initial) return
    const selected = yield* models.resolve(initial)
    if (!compatible(selected)) return
    const fresh = yield* liveOwner
    if (!fresh) return
    return { model: selected, http: HttpOptions.make({ headers: SessionRunnerModel.sessionHeaders(selected, fresh.id, fresh.parentID) }) }
  }))
  return { sessionID: session.id, agentID: agent.id, attemptID: input.attemptID, currentInput, recallRegistration, current,
    providerCurrent,
    publicationCurrent: caught(liveOwner).pipe(Effect.map((fresh) => !!fresh)),
  } satisfies SessionCompaction.NativeMaintenance
})


/** Fixed offered recall access for legacy archive masking only. It has no
 * native maintenance authority or history custody and cannot authorize a
 * typed projection. Fresh policy is read before and after archive writes. */
export const maskAccess = Effect.fnUntraced(function* (input: Pick<NativeInput, "session" | "agent" | "rules" | "materialized">,
  dependencies: Pick<NativeDependencies, "store" | "agents" | "permissions" | "registry">) {
  const { session, agent, materialized, rules } = input
  const { store, agents, registry, permissions } = dependencies
  const registration = registry.currentRegistrationIdentity("context_recall")
  if (!registration || !(yield* caught(WorkingMemoryTurn.reachable({ session, agent, rules, permissions, registry },
    registration, materialized, false, false)))) return
  const snapshot = JSON.stringify({ info: agent.info, instructions: agent.instructions, rules })
  const current = caught(Effect.gen(function* () {
    const fresh = yield* store.get(session.id)
    if (!fresh || fresh.time.archived || fresh.revert || fresh.agent !== session.agent || fresh.projectID !== session.projectID ||
      fresh.parentID !== session.parentID || !isDeepStrictEqual(fresh.location, session.location)) return false
    const selected = yield* agents.select(fresh.agent)
    const effective = [...(selected.info?.permissions.map((rule) => ({ ...rule })) ?? []), ...(yield* store.permissions(session.id))]
    if (selected.id !== agent.id || JSON.stringify({ info: selected.info, instructions: selected.instructions, rules: effective }) !== snapshot) return false
    return !!(yield* WorkingMemoryTurn.reachable({ session: fresh, agent: selected, rules: effective, permissions, registry },
      registration, materialized, false, false)) && registry.currentRegistrationIdentity("context_recall") === registration
  })).pipe(Effect.map((value) => value === true))
  return { registration, current } satisfies SessionCompaction.RecallAccess
})
