export * as WorkingMemoryTurn from "./working-memory"

import { LLM, type Message, type SystemPart, type LLMRequest, type Model } from "@orchestra/llm"
import { Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import type { AgentV2 } from "../../agent"
import type { Database } from "../../database/database"
import { PermissionV2 } from "../../permission"
import { ToolDiscovery } from "../../tool/discovery"
import type { ToolRegistry } from "../../tool/registry"
import type { SessionCompaction } from "../compaction"
import { SessionHistory } from "../history"
import type { SessionSchema } from "../schema"
import type { SessionStore } from "../store"
import { WorkingMemoryView } from "../working-memory-view"
import { RENDER_LIMIT } from "../working-memory-rows"
import { SessionRunnerModel } from "./model"
import { toLLMMessages } from "./to-llm-message"

type Db = Database.Query
const recall = "context_recall"
export const refusal = (reason: string) => Effect.die(new WorkingMemoryView.Refused(reason))
const ownerLocator = (owner: WorkingMemoryView.Owner) => ({ messageID: owner.id, seq: owner.seq })

type Early = {
  readonly db: Db
  readonly session: SessionSchema.Info
  readonly agent: AgentV2.Selection
  readonly model: Model | undefined
  readonly baselineSeq: number
  readonly hook: SessionCompaction.Interface["projection"]
  readonly recallRegistration: object | undefined
  readonly fallback: boolean
}
export type Exceptional = {
  readonly marker: Extract<WorkingMemoryView.Marker, { kind: "bound" | "inactive" }>
  readonly owner: WorkingMemoryView.Owner
  readonly projection?: SessionCompaction.Projection
  readonly window: Effect.Success<ReturnType<typeof WorkingMemoryView.window>>
}
type Prepared = {
  readonly entries: readonly SessionCompaction.Entry[]
  readonly marker: WorkingMemoryView.Marker
  readonly through?: number
  readonly exceptional?: Exceptional
}

function descriptorMatches(input: SessionCompaction.ProjectionInput, value: SessionCompaction.Projection) {
  return value.checkpointID === input.marker.eventID && value.messageID === input.marker.messageID &&
    value.cutSeq === input.fence.pointer.cutSeq && isDeepStrictEqual(value.currentInput, input.currentInput) &&
    isDeepStrictEqual(value.fence, input.fence) && value.recallRegistration === input.recallRegistration &&
    typeof value.block === "string" && value.block.isWellFormed() && value.block.length > 0 &&
    Buffer.byteLength(value.block, "utf8") <= RENDER_LIMIT
}

export const prepare = Effect.fnUntraced(function* (input: Early): Effect.fn.Return<Prepared, import("../error").MessageDecodeError> {
  const { db, session, agent, model, baselineSeq } = input
  const snapshot = yield* db.transaction((tx) => Effect.gen(function* () {
    const marker = yield* WorkingMemoryView.classify(tx, session.id)
    const owner = marker.kind === "bound" || marker.kind === "inactive"
      ? yield* WorkingMemoryView.currentOwner(tx, session.id) : undefined
    return { marker, owner }
  })).pipe(Effect.catchTag("SqlError", Effect.die), Effect.catch((error) => refusal(error.reason)))
  const marker = snapshot.marker
  if (marker.kind === "none" || marker.kind === "legacy") {
    const entries = yield* SessionHistory.entriesForRunner(db, session.id, baselineSeq, marker)
    return { marker, entries, through: entries.at(-1)?.seq }
  }
  const owner = snapshot.owner
  if (!owner || !input.fallback) return yield* refusal("native context is unavailable for this turn")
  let projection: SessionCompaction.Projection | undefined
  if (marker.kind === "bound" && model && input.hook && input.recallRegistration) {
    const request: SessionCompaction.ProjectionInput = { session, agent, model, baselineSeq,
      marker: { eventID: marker.fence.pointer.eventID, messageID: marker.messageID, seq: marker.seq },
      fence: marker.fence, currentInput: ownerLocator(owner), recallRegistration: input.recallRegistration }
    const candidate = yield* input.hook(request)
    if (candidate && descriptorMatches(request, candidate)) projection = candidate
  }
  const view = yield* db.transaction((tx) => Effect.gen(function* () {
    if (!isDeepStrictEqual(yield* WorkingMemoryView.classify(tx, session.id), marker) ||
      !isDeepStrictEqual(yield* WorkingMemoryView.currentOwner(tx, session.id), owner)) return yield* refusal("stale before projection")
    return yield* WorkingMemoryView.window(tx, session.id, baselineSeq, projection?.cutSeq ?? null, owner)
  })).pipe(Effect.catchTag("SqlError", Effect.die), Effect.catch((error) => refusal(error.reason)))
  return { marker, entries: view.entries, through: view.through, exceptional: { marker, owner, projection, window: view } }
})

type Authority = {
  readonly session: SessionSchema.Info
  readonly agent: AgentV2.Selection
  readonly rules: PermissionV2.Ruleset
  readonly permissions: PermissionV2.Interface
  readonly registry: ToolRegistry.Interface
}
const permitted = (input: Authority, name: string) => Effect.gen(function* () {
  return PermissionV2.evaluate(name, "*", input.rules).effect === "allow" &&
    (yield* input.permissions.evaluate({ action: name, resources: ["*"], save: [], sessionID: input.session.id, agent: input.agent.id })) === "allow"
})
export const earlyRecall = Effect.fnUntraced(function* (input: Authority, eligible: boolean) {
  if (!eligible) return
  const token = input.registry.currentRegistrationIdentity(recall)
  if (!token || !(yield* permitted(input, recall)) || input.registry.currentRegistrationIdentity(recall) !== token) return
  return token
})

type Reach = {
  readonly registration: object
  readonly navigator?: object
}
export const reachable = Effect.fnUntraced(function* (input: Authority, registration: object,
  materialized: ToolRegistry.Materialization | undefined, browse: boolean, active: boolean) {
  if (!materialized || materialized.registrationIdentity(recall) !== registration ||
    materialized.definition(recall)?.name !== recall || input.registry.currentRegistrationIdentity(recall) !== registration ||
    !(yield* permitted(input, recall))) return
  if (materialized.definitions.some((tool) => tool.name === recall) &&
    input.registry.currentRegistrationIdentity(recall) === registration) return { registration } satisfies Reach
  if (!browse || !active || input.registry.currentRegistrationIdentity(ToolDiscovery.name) !== undefined ||
    materialized.discoveryRegistrationIdentity?.(recall) !== registration ||
    !materialized.definitions.some((tool) => tool.name === ToolDiscovery.name) ||
    materialized.definition(ToolDiscovery.name)?.name !== ToolDiscovery.name ||
    !(yield* permitted(input, ToolDiscovery.name))) return
  const navigator = materialized.registrationIdentity(ToolDiscovery.name)
  if (!navigator || input.registry.currentRegistrationIdentity(ToolDiscovery.name) !== undefined ||
    input.registry.currentRegistrationIdentity(recall) !== registration) return
  return { registration, navigator } satisfies Reach
})
const advisoryPart = (projection: SessionCompaction.Projection): SystemPart => ({
  type: "text", text: projection.block,
  metadata: { contextMemory: true, format: "rivet-working-memory/v1", checkpointID: projection.checkpointID },
})
export function advisory(projection: SessionCompaction.Projection | undefined, system: readonly SystemPart[]) {
  return projection ? [advisoryPart(projection), ...system] : [...system]
}

export const assertOrdinary = Effect.fnUntraced(function* (db: Db, sessionID: string, wanted: WorkingMemoryView.Marker) {
  if (wanted.kind !== "none" && wanted.kind !== "legacy") return yield* refusal("ordinary history is not authorized")
  const current = yield* db.transaction((tx) => WorkingMemoryView.classify(tx, sessionID)).pipe(
    Effect.catchTag("SqlError", Effect.die), Effect.catch((error) => refusal(error.reason)))
  if (!isDeepStrictEqual(current, wanted)) return yield* refusal("ordinary history changed")
})

/** Validate the actual final wire, including native tool definitions rather than
 * mere names: a renamed, duplicated or schema/metadata-altered tool is not recall. */
export function validWire(wire: LLMRequest, projection: SessionCompaction.Projection | undefined,
  expectedOwner: readonly Message[], ownerID: string, reach: Reach | undefined,
  materialized: ToolRegistry.Materialization | undefined, rawMessages: readonly Message[],
  system: { readonly prefix: string; readonly prefixLength: number; readonly approved: string; readonly history: string }) {
  // Only the actual Frontier return may extend the original constructed
  // system prompt. Both serialized observations were made before any later
  // await; matching text or a familiar prefix is not authority for a new part.
  if (!Number.isSafeInteger(system.prefixLength) || system.prefixLength < 0 ||
    JSON.stringify(wire.system.slice(0, system.prefixLength)) !== system.prefix ||
    JSON.stringify(wire.system) !== system.approved ||
    JSON.stringify(wire.messages.filter((message) => message.role === "system")) !== system.history ||
    !isDeepStrictEqual(wire.messages.filter((message) => message.role === "system"),
      rawMessages.filter((message) => message.role === "system"))) return false
  const blocks = wire.system.filter((part) => part.metadata?.contextMemory === true)
  if (wire.messages.some((message) => message.metadata?.contextMemory === true) ||
    (projection ? blocks.length !== 1 || !isDeepStrictEqual(blocks[0], advisoryPart(projection)) ||
      wire.system.filter((part) => part.text === projection.block).length !== 1 ||
      wire.messages.some((message) => message.role === "system" &&
        message.content.some((part) => part.type === "text" && part.text === projection.block)) : blocks.length !== 0)) return false
  const owners = wire.messages.filter((message) => message.id === ownerID)
  if (expectedOwner.length !== 1 || owners.length !== 1 || !isDeepStrictEqual(owners, expectedOwner) ||
    !isDeepStrictEqual(wire.messages.filter((message) => message.role === "user"),
      rawMessages.filter((message) => message.role === "user"))) return false
  if (!projection) return isDeepStrictEqual(wire.messages, rawMessages)
  if (!reach || !materialized || new Set(wire.tools.map((tool) => tool.name)).size !== wire.tools.length ||
    !isDeepStrictEqual(wire.tools, materialized.definitions)) return false
  const name = reach.navigator ? ToolDiscovery.name : recall
  const canonical = materialized.definition(name)
  const offered = wire.tools.filter((tool) => tool.name === name)
  if (!canonical || offered.length !== 1 || !isDeepStrictEqual(offered[0], canonical)) return false
  const choice = wire.toolChoice
  return choice === undefined || (choice.type === "auto" || choice.type === "required") && choice.name === undefined ||
    choice.type === "tool" && choice.name === name
}

/** Positive, finite, conservative UTF-8 upper envelope for this exceptional
 * path. This is an input-byte bound, never provider-reported token usage. */
export function envelope(wire: LLMRequest) {
  const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0
  const route = wire.model.route.defaults
  const model = wire.model.defaults
  const contextValues = [route.limits?.context, model?.limits?.context]
  const inputValues = [route.limits?.input, model?.limits?.input]
  const outputValues = [wire.generation?.maxTokens, route.generation?.maxTokens, model?.generation?.maxTokens,
    route.limits?.output, model?.limits?.output]
  const contexts = contextValues.filter(positive), inputs = inputValues.filter(positive), outputs = outputValues.filter(positive)
  const bytes = Buffer.byteLength(JSON.stringify({ system: wire.system, messages: wire.messages, tools: wire.tools }), "utf8")
  if (!contexts.length || !outputs.length ||
    [...contextValues, ...inputValues, ...outputValues].some((n) => n !== undefined && !positive(n))) return { fits: false, bytes }
  const limit = Math.min(Math.min(...contexts) - Math.max(...outputs), ...inputs)
  return { fits: Number.isSafeInteger(limit) && limit > 0 && bytes <= limit, bytes, limit }
}
type Final = Authority & {
  readonly db: Db
  readonly baselineSeq: number
  readonly exceptional: Exceptional
  readonly store: SessionStore.Interface
  readonly agents: AgentV2.Interface
  readonly models: SessionRunnerModel.Interface
  readonly nativeCurrent: (session: SessionSchema.Info) => Effect.Effect<boolean>
  readonly materialized?: ToolRegistry.Materialization
  readonly reach?: Reach
  readonly browse: boolean
  readonly active: boolean
  readonly rawMessages: readonly Message[]
  readonly system: { readonly prefix: string; readonly prefixLength: number; readonly approved: string; readonly history: string }
}
const compatible = (current: Model, model: Model) =>
  current.id === model.id && current.provider === model.provider &&
  isDeepStrictEqual(SessionRunnerModel.reference(current), SessionRunnerModel.reference(model)) &&
  current.route.id === model.route.id && current.route.protocol === model.route.protocol &&
  isDeepStrictEqual(current.route.endpoint, model.route.endpoint) &&
  isDeepStrictEqual(current.route.defaults, model.route.defaults) &&
  isDeepStrictEqual(current.defaults, model.defaults) &&
  isDeepStrictEqual(current.compatibility, model.compatibility)

const liveAuthority = Effect.fnUntraced(function* (input: Final) {
  const fresh = yield* input.store.get(input.session.id)
  if (!fresh || fresh.time.archived || fresh.revert || fresh.agent !== input.session.agent || fresh.parentID !== input.session.parentID ||
    fresh.projectID !== input.session.projectID || !isDeepStrictEqual(fresh.location, input.session.location) ||
    !isDeepStrictEqual(fresh.model, input.session.model) || (yield* input.store.scope(fresh.id)) !== undefined ||
    !(yield* input.nativeCurrent(fresh))) return
  const agent = yield* input.agents.select(fresh.agent)
  const rules = [...(agent.info?.permissions.map((rule) => ({ ...rule })) ?? []), ...(yield* input.store.permissions(fresh.id))]
  if (agent.id !== input.agent.id || !isDeepStrictEqual(agent.info, input.agent.info) ||
    !isDeepStrictEqual(agent.instructions, input.agent.instructions) || !isDeepStrictEqual(rules, input.rules)) return
  return { fresh, agent, rules }
})

/** Last wire boundary after folding and Frontier. Requery even earlier mutable
 * suffix rows, revalidate the currently native route and permissions, and refuse
 * on any change instead of dispatching a stale descriptor or retrying forever. */
export const beforeProvider = Effect.fnUntraced(function* (input: Final, wire: LLMRequest) {
  const initial = yield* liveAuthority(input)
  if (!initial) return yield* refusal("authority changed")
  const selected = yield* input.models.resolve(initial.fresh).pipe(
    Effect.catch(() => refusal("model route unavailable")))
  if (!compatible(selected, wire.model)) return yield* refusal("model route changed")
  const projection = input.exceptional.projection
  if (projection) {
    const reach = yield* reachable({ ...input, ...initial, session: initial.fresh }, projection.recallRegistration,
      input.materialized, input.browse, input.active)
    if (!reach || !isDeepStrictEqual(reach, input.reach) || reach.registration !== input.reach?.registration ||
      reach.navigator !== input.reach?.navigator ||
      !(yield* input.db.transaction((tx) => projection.current(tx)).pipe(Effect.catchTag("SqlError", Effect.die))))
      return yield* refusal("recall or memory custody changed")
  }
  const finalModel = yield* input.models.resolve(initial.fresh).pipe(
    Effect.catch(() => refusal("model route unavailable")))
  if (!compatible(finalModel, wire.model) || !compatible(finalModel, selected))
    return yield* refusal("model route changed")
  const live = yield* liveAuthority(input)
  if (!live) return yield* refusal("authority changed")
  if (projection) {
    const reach = yield* reachable({ ...input, ...live, session: live.fresh }, projection.recallRegistration, input.materialized, input.browse, input.active)
    if (!reach || reach.registration !== input.reach?.registration || reach.navigator !== input.reach?.navigator)
      return yield* refusal("recall permission or registration changed")
  }
  const { marker, owner, window } = input.exceptional
  const expectedOwner = yield* input.db.transaction((tx) => Effect.gen(function* () {
    // Read-only domain/causal inventory proof in this SAME final SQLite
    // snapshot, after the last awaited model/permission checks.
    if (projection && !(yield* projection.current(tx))) return yield* refusal("live inventory or causal custody changed")
    if (!isDeepStrictEqual(yield* WorkingMemoryView.classify(tx, input.session.id), marker) ||
      !isDeepStrictEqual(yield* WorkingMemoryView.currentOwner(tx, input.session.id), owner)) return yield* refusal("current fence or owner changed")
    const again = yield* WorkingMemoryView.window(tx, input.session.id, input.baselineSeq, projection?.cutSeq ?? null, owner)
    if (!isDeepStrictEqual(again.rows, window.rows)) return yield* refusal("physical suffix changed")
    const current = again.entries.find((entry) => entry.seq === owner.seq && entry.message.id === owner.id && entry.message.type === "user")
    return current ? toLLMMessages([current.message], finalModel) : yield* refusal("current wire owner unavailable")
  })).pipe(Effect.catchTag("SqlError", Effect.die), Effect.catch((error) => refusal(error.reason)))
  if (projection && (input.registry.currentRegistrationIdentity(recall) !== projection.recallRegistration ||
    input.reach?.navigator && input.registry.currentRegistrationIdentity(ToolDiscovery.name) !== undefined))
    return yield* refusal("recall registration changed")
  const currentWire = LLM.updateRequest(wire, { model: finalModel,
    http: { headers: SessionRunnerModel.sessionHeaders(finalModel, live.fresh.id, live.fresh.parentID) } })
  if (!validWire(currentWire, projection, expectedOwner, owner.id, input.reach, input.materialized, input.rawMessages, input.system))
    return yield* refusal("working-memory advisory, system, current owner or recall wire changed")
  const measured = envelope(currentWire)
  if (!measured.fits) return yield* refusal("final context envelope exceeds the bounded capacity")
  yield* Effect.annotateCurrentSpan({ "orchestra.working_memory.envelope_bytes": measured.bytes,
    "orchestra.working_memory.capacity": measured.limit! })
  return currentWire
})
