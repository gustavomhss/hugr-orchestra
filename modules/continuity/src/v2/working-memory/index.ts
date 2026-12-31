import { VERSION, type ApplyInput, type ExactField, type ExactLocation, type Field, type HostWitness, type IncrementalApplyInput, type IncrementalHostWitness, type Item,
  type Result, type RetainedValidationInput, type Retirement, type SourceRef, type WorkingMemoryArtifact } from "./types"
import { exactField, fieldsShape, itemID, parseEnvelope, Rejected, require, unique } from "./protocol"
import { checkArtifact, seal } from "./artifact"
import { checkNewEvidence, directedRetirement, displayedExact, guarded, locate, protectedItem, requireDirectedRetirement } from "./evidence"
import { boundarySource, canonicalRefs, evidenceSource, inventory, ownerSource, refs, resolveRef, sourceRef, type Context } from "./witness"
import { prepareIncremental, prepareReference, referenceValidation, retainedValidation } from "./context"
import { proofReferences } from "./retention"

export type { ApplyInput, AliasHighWater, Boundary, Caps, Coverage, IncrementalApplyInput, IncrementalHostWitness, PriorAnchor, ExactField, ExactLocation, Fields, HostWitness, InventoryEntry, Item, MessageRole, Now, OwnerKind, Reason,
  Result, RetainedValidationInput, Retirement, Section, SourceKind, SourceRef, SourceStatus, SourceWitness, WorkingMemoryArtifact } from "./types"
export { VERSION, SECTIONS, IDENTITY_ARGS } from "./types"
export { coverage, fingerprintSource } from "./witness"
export { renderWorkingMemory } from "./artifact"
export { retainedReferences, validationReferences, visibleReferences, workingMemoryAnchor } from "./retention"

function result(run: () => WorkingMemoryArtifact): Result {
  try { return { ok: true, artifact: run() } }
  catch (error) { return { ok: false, reason: error instanceof Rejected ? error.reason : "invalid-shape" } }
}

export function validateWorkingMemory(artifact: WorkingMemoryArtifact, hostWitness: HostWitness): Result {
  return result(() => {
    const context = referenceValidation(artifact, hostWitness)
    checkArtifact(artifact, context)
    return structuredClone(artifact)
  })
}

/** Bounded restart/open validation. The exact persisted receipt and read authority belong to the
 * host; this verifies only structural equality, exact witnesses and artifact integrity. */
export function validateRetainedWorkingMemory(input: RetainedValidationInput): Result {
  return result(() => {
    retainedValidation(input)
    return structuredClone(input.artifact)
  })
}

const ordered = <T>(obj: Record<string, T>) => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
const newer = (refs: readonly SourceRef[], after: number | null) => after !== null && refs.length > 0 && refs.every((ref) => ref.seq > after)

/** Pure atomic reducer. Source location proves provenance only, not semantic revocation, correctness
 * or permission. Publication must recheck the host's current owner, safe prefix and actual wire budget. */
export function applyWorkingMemory(input: ApplyInput): Result {
  return result(() => {
    const prepared = prepareReference(input.host, input.prior)
    return reduce(prepared.context, input.response, prepared.previous)
  })
}
export function applyIncrementalWorkingMemory(input: IncrementalApplyInput): Result {
  return result(() => {
    const prepared = prepareIncremental(input.host, input.prior)
    return reduce(prepared.context, input.response, prepared.previous)
  })
}
/** Preflight the same reducer context before any producer invocation. Only explicit
 * domain rejection is classified; unexpected defects propagate, never as a retry code. */
export function prepareIncrementalWorkingMemory(host: IncrementalHostWitness, prior?: WorkingMemoryArtifact) {
  try {
    const prepared = prepareIncremental(structuredClone(host), prior === undefined ? undefined : structuredClone(prior))
    const { context, previous } = prepared
    require([...new Set([...(previous?.protectedIDs ?? []), ...context.host.protectedIDs])]
      .every((id) => previous?.items.some((item) => item.id === id)), "protected-item")
    inventory(context.host.inventory, context)
    require([...context.sources.values()].some((source) => boundarySource(source, context.host.boundary)), "invalid-now")
    return { ok: true as const, apply: (response: string): Result => {
      try { return { ok: true, artifact: reduce(context, response, previous) } }
      catch (error) {
        if (error instanceof Rejected) return { ok: false, reason: error.reason }
        throw error
      }
    } }
  } catch (error) {
    if (error instanceof Rejected) return { ok: false as const, reason: error.reason }
    throw error
  }
}
function reduce(context: Context, response: string, previous?: WorkingMemoryArtifact): WorkingMemoryArtifact {
  const host = context.host
  const priorBoundary = previous?.boundary.seq ?? null
  const envelope = parseEnvelope(response, host.caps.producerBytes, host.caps.ops)
  const live = new Map(previous?.items.map((item) => [item.id, item]))
  const touched = new Set<string>(), handles = new Map<string, string>()
  const protectedIDs = new Set([...(previous?.protectedIDs ?? []), ...host.protectedIDs])
  require([...protectedIDs].every((id) => live.has(id)), "protected-item")
  const retired: Retirement[] = []
  let next = previous?.next ?? 1
  // Allocate handles before evaluating dependencies, even when forward-referenced. IDs can never recycle.
  for (const op of envelope.ops) {
    if (op.op !== "add") {
      require(live.has(op.id) && !touched.has(op.id), "invalid-shape")
      touched.add(op.id)
      continue
    }
    require(next < Number.MAX_SAFE_INTEGER, "limit-exceeded")
    if (op.key !== undefined) {
      require(!handles.has(op.key), "invalid-shape")
      handles.set(op.key, `m${next}`)
    }
    next++
  }
  next = previous?.next ?? 1
  for (const op of envelope.ops) {
    const source = canonicalRefs(refs(op.src ?? [], context))
    const base = op.op === "add" ? undefined : live.get(op.id)!
    if (op.op === "retire") {
      const protectedChange = protectedIDs.has(op.id)
      const isGuarded = guarded(base!)
      if (protectedChange || isGuarded) {
        require(priorBoundary !== null && newer(source, priorBoundary), "protected-item")
        if (isGuarded) {
          require(op.quote !== undefined && source.some((ref) => ownerSource(resolveRef(ref, context), host.ownerKind)), "protected-item")
          const quote = locate("quote", op.quote, source, context, priorBoundary)
          require(quote.text === op.quote, "protected-item")
          if (directedRetirement(base!)) requireDirectedRetirement(previous!, base!, quote.location, context)
          retired.push({ id: op.id, guarded: true, afterSeq: priorBoundary, src: source, quote: quote.location })
        } else {
          require(source.some((ref) => evidenceSource(ref, context)) && op.quote === undefined, "protected-item")
          retired.push({ id: op.id, guarded: false, afterSeq: priorBoundary, src: source })
        }
      } else require(op.quote === undefined, "invalid-shape")
      live.delete(op.id)
      protectedIDs.delete(op.id)
      continue
    }
    const section = op.op === "add" ? op.section : base!.section
    require(fieldsShape(section, op.fields, op.op === "update"), "invalid-shape")
    require(!base || !guarded(base), "protected-item")
    if (base && protectedIDs.has(base.id)) require(newer(source, priorBoundary) && source.some((ref) => evidenceSource(ref, context)), "protected-item")
    const fields: Record<string, Field> = { ...base?.fields }
    const exact: Partial<Record<ExactField, ExactLocation>> = { ...base?.exact }
    for (const [name, value] of Object.entries(op.fields)) {
      if (value === null) {
        delete fields[name]
        if (exactField(name)) delete exact[name]
      } else if (exactField(name)) {
        require(typeof value === "string", "invalid-shape")
        const freshGuard = !base && (section === "rules" || section === "decisions" &&
          (op.fields.by === "user" || op.fields.by === "agreed"))
        const displayed = previous && !freshGuard ? displayedExact(previous.items, name, value) : []
        const located = locate(name, value, source, context, priorBoundary, displayed)
        fields[name] = located.text
        exact[name] = located.location
      } else if (Array.isArray(value)) {
        const needs = value.map((need) => handles.get(need) ?? need)
        require(needs.every(itemID) && unique(needs), "invalid-dependency")
        fields[name] = needs
      } else fields[name] = value
    }
    if (base) require(!guarded({ section, fields }), "protected-item")
    if (!base && priorBoundary !== null && guarded({ section, fields })) {
      // Fresh ornamental citation cannot disguise an old exact owner quote. Reconfirmation is
      // source-grounded; the host still cannot infer the owner's semantic intent.
      if (section === "objective") require(source.some((ref) => ref.seq > priorBoundary && ownerSource(resolveRef(ref, context), host.ownerKind)), "protected-item")
      else require(exact.quote && exact.quote.source.seq > priorBoundary, "protected-item")
    }
    checkNewEvidence(section, fields, source, base ? priorBoundary : null, context)
    const id = base?.id ?? `m${next++}`
    const item = { id, section, fields: ordered(fields), src: canonicalRefs([...(base?.src ?? []), ...source]), exact: ordered(exact) }
    live.set(id, item)
    if (protectedItem(item)) protectedIDs.add(id)
  }
  const items = [...live.values()].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
  require(items.filter((item) => item.section === "objective").length <= 1, "invalid-shape")
  const body = { version: VERSION, sessionID: host.sessionID, inputID: host.inputID, ownerKind: host.ownerKind,
    owner: sourceRef(context.owner), boundary: { ...host.boundary }, coverage: context.coverage, next, items,
    now: { doing: envelope.now.doing, next: envelope.now.next, src: canonicalRefs(refs(envelope.now.src, context)) },
    protectedIDs: [...protectedIDs].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))),
    inventory: inventory(host.inventory, context), retired } as const
  const artifact = seal({ ...body, proofRefs: proofReferences(body, context) })
  checkArtifact(artifact, context)
  return artifact
}
