import { Buffer } from "node:buffer"
import { channel } from "node:diagnostics_channel"
import { isDeepStrictEqual, types } from "node:util"
import { AtlasGroup } from "@orchestra/protocol/groups/atlas"
import { Location } from "@orchestra/schema/location"
import { Effect, Exit, Option, Schema, SchemaAST, SchemaIssue } from "effect"
import { HttpServerResponse } from "effect/unstable/http"
import { HttpApiError, HttpApiSchema } from "effect/unstable/httpapi"

const endpoint = AtlasGroup.endpoints["atlas.snapshot"]
if (endpoint.name !== "atlas.snapshot") throw new Error("Atlas snapshot endpoint is missing")
if (endpoint.success.size !== 1) throw new Error("Atlas snapshot requires one success schema")
// `success` erases the endpoint's generic type. This is its sole declared success codec, already transformed
// by HttpApiEndpoint; retaining it avoids a second contract definition or different JSON conversion.
const success = [...endpoint.success][0] as (typeof endpoint)["~Success"]
// Match the canonical builder through the public annotation resolver; its convenience getters are internal.
const encoding = SchemaAST.resolveAt<HttpApiSchema.Encoding>("~httpApiEncoding")(success.ast)
  ?? { _tag: "Json", contentType: "application/json" }
if (encoding._tag !== "Json" || HttpApiSchema.isNoContent(success.ast)) {
  throw new Error("Atlas snapshot requires a JSON response body")
}
const responseOptions = {
  status: SchemaAST.resolveAt<number>("httpApiStatus")(success.ast) ?? 200,
  contentType: encoding.contentType,
}
const encode = Schema.encodeUnknownEffect(success)
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024
// Bound the retained input too: the wire codec can omit arbitrarily large extra properties. These are logical
// traversal budgets (UTF-16 units and fixed weights), not a promise about the engine's exact heap allocation.
const MAX_INPUT_WEIGHT = 128 * 1024 * 1024
const MAX_INPUT_MEMBERS = 2_000_000
const MAX_INPUT_DEPTH = 128
const MAX_FROZEN_PROOFS = 65_536
// Shared with the bundled native reader and subscribed only by the isolated Actions fixture.
const diagnostics = channel("orchestra.atlas.r36.snapshot")

export type AtlasSnapshotResponseInput = (typeof endpoint)["~Success"]["Type"]
type SnapshotContext = { readonly root: string; readonly accessContextId: string }
type InputBudget = { weight: number; members: number }
type TraversalDiagnostics = {
  budget?: "depth-limit" | "member-limit"
  proofHits: number
  equalityProofHits: number
}
type FrozenProof = {
  readonly weight: number
  readonly members: number
  readonly depth: number
  equalTo?: object
}
type InputMemo = { readonly proofs: WeakMap<object, FrozenProof>; count: number }
type Entry = {
  readonly input: AtlasSnapshotResponseInput
  readonly context: SnapshotContext
  readonly text: string
  readonly memo: InputMemo
}

export const encodeAtlasSnapshotResponse = (input: AtlasSnapshotResponseInput) =>
  HttpApiError.HttpApiSchemaError.wrap("Body", encode(input).pipe(
    Effect.flatMap((value) => Effect.try({
      try: () => JSON.stringify(value),
      catch: (cause) => new Schema.SchemaError(new SchemaIssue.InvalidValue(Option.some(value), { message: String(cause) })),
    })),
  ))

/** One private response per handler instance. Every call observes the native store before considering reuse. */
export function makeAtlasSnapshotResponse<E, R>(
  read: () => Effect.Effect<AtlasSnapshotResponseInput, E, R>,
  context: (location: Location.Info) => SnapshotContext,
  serialize = encodeAtlasSnapshotResponse,
) {
  let entry: Entry | undefined
  let generation = 0
  return () => Effect.gen(function* () {
    const trace = diagnostics.hasSubscribers ? diagnostics : undefined
    const traversal: TraversalDiagnostics | undefined = trace ? { proofHits: 0, equalityProofHits: 0 } : undefined
    const reading = read()
    const readStarted = trace ? performance.now() : 0
    const input = yield* (trace ? reading.pipe(Effect.onExit((exit) => Effect.sync(() => {
      trace.publish({ stage: "response.read", ms: performance.now() - readStarted, result: Exit.isFailure(exit) ? "failure" : "success" })
    }))) : reading)
    const fresh = entry === undefined
    const memo: InputMemo = entry?.memo ?? { proofs: new WeakMap(), count: 0 }
    const eligibilityStarted = trace ? performance.now() : 0
    const rejection = inputRejection(input, memo, traversal)
    trace?.publish({
      stage: "response.eligibility", ms: performance.now() - eligibilityStarted, result: rejection ?? "eligible",
      proofHits: traversal?.proofHits, proofs: memo.count, proofLimit: MAX_FROZEN_PROOFS,
    })
    if (rejection) {
      entry = undefined
      generation++
      trace?.publish({ stage: "response.cache", result: "input-rejected", generation })
      return input
    }
    const identityStarted = trace ? performance.now() : 0
    const current = context(input.location)
    const binding = { root: current.root, accessContextId: current.accessContextId }
    const eligible = eligibleIdentity(input, binding)
    trace?.publish({ stage: "response.identity", ms: performance.now() - identityStarted, result: eligible ? "eligible" : "identity-rejected" })
    if (!eligible) {
      entry = undefined
      generation++
      trace?.publish({ stage: "response.cache", result: "identity-rejected", generation })
      return input
    }
    if (entry) {
      const equalityStarted = trace ? performance.now() : 0
      const matches = isDeepStrictEqual(binding, entry.context) && sameData(input, entry.input, entry.memo, traversal)
      trace?.publish({
        stage: "response.equality", ms: performance.now() - equalityStarted, result: matches ? "hit" : "miss",
        equalityProofHits: traversal?.equalityProofHits,
      })
      if (matches) {
        trace?.publish({ stage: "response.cache", result: "hit", generation })
        // A new response encodes the retained immutable string into a new body; consumers never receive cache bytes.
        return textResponse(entry.text, trace)
      }
    }
    // Proofs may point only into their own captured entry. A replacement drops the old memo with that entry.
    const retained: InputMemo = fresh ? memo : { proofs: new WeakMap(), count: 0 }
    entry = undefined
    const candidate = ++generation
    // Encode the same independent capture that could be admitted. Cloning after an Effectful encoder would allow
    // an external mutation during a yield to associate newly changed input with previously validated bytes.
    const captureStarted = trace ? performance.now() : 0
    const captured = yield* Effect.try({
      try: () => freeze({
        location: new Location.Info(structuredClone({ ...input.location })),
        data: structuredClone(input.data),
      }),
      catch: (cause) => cause,
    }).pipe(Effect.option)
    trace?.publish({ stage: "response.cloneFreeze", ms: performance.now() - captureStarted, result: Option.isNone(captured) ? "failure" : "success" })
    if (Option.isNone(captured)) {
      trace?.publish({ stage: "response.cache", result: "clone-failed", generation })
      return input
    }
    const serializeStarted = trace ? performance.now() : 0
    const text = yield* serialize(captured.value).pipe(Effect.option)
    trace?.publish({ stage: "response.serialize", ms: performance.now() - serializeStarted, result: Option.isNone(text) ? "failure" : "success" })
    if (Option.isNone(text)) {
      trace?.publish({ stage: "response.cache", result: "serialize-failed", generation })
      return input
    }
    const bytes = Buffer.byteLength(text.value, "utf8")
    if (bytes > MAX_RESPONSE_BYTES) {
      trace?.publish({ stage: "response.cache", result: "wire-limit", bytes, generation })
      return input
    }
    if (candidate === generation) entry = { input: captured.value, context: binding, text: text.value, memo: retained }
    trace?.publish({ stage: "response.cache", result: candidate === generation ? "admitted" : "superseded", bytes, generation })
    return textResponse(text.value, trace)
  }).pipe(
    // Read failures and interruption cannot leave an earlier successful response eligible for a later request.
    Effect.onExit((exit) => Exit.isFailure(exit) ? Effect.sync(() => {
      entry = undefined
      generation++
      if (diagnostics.hasSubscribers) diagnostics.publish({ stage: "response.cache", result: "failure", generation })
    }) : Effect.void),
  )
}

function textResponse(text: string, trace: typeof diagnostics | undefined) {
  const started = trace ? performance.now() : 0
  const response = HttpServerResponse.text(text, responseOptions)
  if (trace) {
    const bytes = Number(response.headers["content-length"] ?? Number.NaN)
    trace.publish({ stage: "response.body", ms: performance.now() - started,
      ...(Number.isSafeInteger(bytes) && bytes >= 0 ? { bytes } : {}) })
  }
  return response
}

function inputRejection(input: AtlasSnapshotResponseInput, memo: InputMemo, trace: TraversalDiagnostics | undefined) {
  if (typeof input !== "object" || input === null || types.isProxy(input) || Object.getPrototypeOf(input) !== Object.prototype) return "input-shape"
  const keys = Reflect.ownKeys(input)
  if (keys.length !== 2 || !keys.every((key) => {
    const property = Object.getOwnPropertyDescriptor(input, key)
    return (key === "location" || key === "data") && property?.enumerable && "value" in property
  })) return "input-shape"
  const budget = { weight: MAX_INPUT_WEIGHT - 128, members: MAX_INPUT_MEMBERS - 2 }
  if (!plainData(input.location, budget, memo, trace, Location.Info.prototype) || !plainData(input.data, budget, memo, trace)) {
    if (budget.weight < 0) return "weight-limit"
    if (budget.members < 0) return "member-limit"
    return trace?.budget ?? "non-plain"
  }
  if (input.data?.state !== "ok"
    || typeof input.location?.directory !== "string"
    || typeof input.location?.project?.id !== "string"
    || typeof input.location?.project?.directory !== "string") return "input-state"
  return undefined
}

function eligibleIdentity(input: AtlasSnapshotResponseInput, context: SnapshotContext): boolean {
  if (input.data.state !== "ok" || typeof context.root !== "string" || !context.root
    || typeof context.accessContextId !== "string" || !context.accessContextId) return false
  const manifest = input.data.readManifest
  const operation = input.data.readOperation
  const catalog = input.data.catalog
  if (!manifest || !operation || !catalog || !manifest.manifestId || !operation.operationDigest || !operation.cacheKey) return false
  if (!operation.operation) return false
  const policy = operation.operation.policy
  if (typeof policy !== "object" || policy === null || Array.isArray(policy)
    || !("readMode" in policy) || !("accessContextId" in policy) || !("sources" in policy)) return false
  return manifest.projectId === input.location.project.id
    && manifest.policy?.accessContextId === context.accessContextId
    && operation.manifestId === manifest.manifestId
    && catalog.manifestId === manifest.manifestId
    && catalog.coverage?.universe?.accessContextId === context.accessContextId
    && operation.operation.kind === "snapshot"
    && operation.operation.scope === "."
    && operation.operation.granularity === "file"
    && operation.operation.direction === "none"
    && operation.operation.maxDepth === null
    && operation.operation.quantifier === null
    && operation.operation.predicates === null
    && isDeepStrictEqual(operation.operation.relations, ["contains", "depends-on"])
    && policy.readMode === "inspection"
    && policy.accessContextId === context.accessContextId
    && isDeepStrictEqual(policy.sources, manifest.consistency?.sources)
}

/** Only own data properties with ordinary prototypes can participate in a validation-equivalence proof. */
function plainData(value: unknown, budget: InputBudget, memo: InputMemo, trace: TraversalDiagnostics | undefined, prototype: object = Object.prototype, parents = new WeakSet<object>(), depth = 0): boolean {
  if (depth > MAX_INPUT_DEPTH) {
    if (trace) trace.budget = "depth-limit"
    return false
  }
  if (value === null || value === undefined || typeof value === "boolean") return consume(budget, 8)
  if (typeof value === "string") return consume(budget, 16 + value.length * 2)
  if (typeof value === "number") return Number.isFinite(value) && consume(budget, 8)
  if (typeof value !== "object" || types.isProxy(value) || parents.has(value)) return false
  const array = Array.isArray(value)
  if (Object.getPrototypeOf(value) !== (array ? Array.prototype : prototype)) return false
  const proof = memo.proofs.get(value)
  if (proof !== undefined) {
    // A repeated occurrence still pays its full logical cost, including when a DAG repeats a subtree.
    budget.members -= proof.members
    if (trace) {
      trace.proofHits++
      if (depth + proof.depth > MAX_INPUT_DEPTH) trace.budget = "depth-limit"
    }
    return budget.members >= 0 && depth + proof.depth <= MAX_INPUT_DEPTH && consume(budget, proof.weight)
  }
  const weight = budget.weight
  const members = budget.members
  if (!consume(budget, 64)) return false
  if (array && value.length > budget.members) {
    if (trace) trace.budget = "member-limit"
    return false
  }
  const keys = Reflect.ownKeys(value)
  budget.members -= keys.length
  if (budget.members < 0) return false
  if (array && keys.length !== value.length + 1) return false
  parents.add(value)
  let frozenDepth = memo.count < MAX_FROZEN_PROOFS && Object.isFrozen(value) ? 0 : undefined
  const valid = keys.every((key, index) => {
    // Array index keys precede the built-in length property in ascending order.
    if (array && index === keys.length - 1) return key === "length"
    if (array && key !== String(index)) return false
    const property = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== "string" || !consume(budget, 16 + key.length * 2) || property?.enumerable !== true
      || !("value" in property) || !plainData(property.value, budget, memo, trace, Object.prototype, parents, depth + 1)) return false
    if (frozenDepth === undefined) return true
    if (typeof property.value !== "object" || property.value === null) {
      frozenDepth = Math.max(frozenDepth, 1)
      return true
    }
    // A frozen parent can reuse a walk only after every object child has its own proof.
    const child = memo.proofs.get(property.value)
    frozenDepth = child === undefined ? undefined : Math.max(frozenDepth, child.depth + 1)
    return true
  })
  parents.delete(value)
  if (valid && frozenDepth !== undefined && memo.count < MAX_FROZEN_PROOFS) {
    memo.proofs.set(value, { weight: weight - budget.weight, members: members - budget.members, depth: frozenDepth })
    memo.count++
  }
  return valid
}

function consume(budget: InputBudget, weight: number): boolean {
  budget.weight -= weight
  return budget.weight >= 0
}

// Eligibility has already excluded getters, symbols, cycles and non-data prototypes. Record property order
// still matters: the canonical schema encoder and JSON.stringify preserve it in the response bytes.
function sameData(left: unknown, right: unknown, memo: InputMemo, trace: TraversalDiagnostics | undefined): boolean {
  if (Object.is(left, right)) return true
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) return false
  if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return false
  const proof = memo.proofs.get(left)
  if (proof?.equalTo === right) {
    if (trace) trace.equalityProofHits++
    return true
  }
  const keys = Object.keys(left)
  const previous = Object.keys(right)
  const equal = keys.length === previous.length && keys.every((key, index) =>
    key === previous[index] && sameData((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key], memo, trace))
  if (equal && proof !== undefined) proof.equalTo = right
  return equal
}

// Only the independent capture is frozen; no object owned by Location or the native reader is modified.
function freeze<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value
  Object.values(value).forEach(freeze)
  return Object.freeze(value)
}
