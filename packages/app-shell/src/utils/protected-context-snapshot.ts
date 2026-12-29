import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import type { ProtectedContextSnapshot } from "@orchestra/session-ui/transcript-model"
import { Option } from "effect"

const MAX_ITEMS = 2048
const MAX_SOURCES = 8192
// Repeated citations may exceed distinct-source count, but a 2 MiB native
// artifact cannot contain this many full locators. Bound malformed traversal.
const MAX_REFERENCE_OCCURRENCES = MAX_SOURCES * 4
const MAX_QUOTE_BYTES = 8192
const MAX_TOTAL_BYTES = 2 * 1024 * 1024
const encoder = new TextEncoder()
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value)
const boundedArray = (value: unknown, limit: number): value is unknown[] => Array.isArray(value) && value.length <= limit
// Match the native exact single-line literal bound, including controls that
// could otherwise mislead the human reading a historical snapshot.
const safeQuote = (value: unknown): value is string => typeof value === "string" && value.isWellFormed() &&
  value.trim().length > 0 && !/[\u0000-\u0008\u000a-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/u.test(value)

type Ref = SessionWorkingMemory.SourceRef
// Native physical identity is the session, message, and part; differing sequence
// or custody is contradictory evidence for the same part, not another identity.
const physicalKey = (ref: Ref) => JSON.stringify([ref.sessionID, ref.messageID, ref.partID])
const referenceIdentity = (ref: Ref) => JSON.stringify([
  ref.sessionID, ref.messageID, ref.partID, ref.seq, ref.custodyDigest,
  ref.kind, ref.status, ref.alias, ref.reservedAlias, ref.reservedAnswerAlias, ref.hash,
])

function* retainedReferences(artifact: SessionWorkingMemory.Artifact): Iterable<Ref> {
  yield artifact.owner
  yield* artifact.proofRefs
  yield* artifact.now.src
  for (const item of artifact.items) {
    yield* item.src
    for (const location of Object.values(item.exact)) if (location) yield location.source
  }
  for (const receipt of artifact.retired) {
    yield* receipt.src
    if (receipt.quote) yield receipt.quote.source
  }
}

// The native host checks question payload, answer, owner and physical custody.
// The display can only check the retained structural companion; it cannot
// establish those underlying facts from a reference's opaque hashes.
function physicalPartReferences(artifact: SessionWorkingMemory.Artifact) {
  const byPhysicalPart = new Map<string, Map<string, Ref>>()
  for (const ref of retainedReferences(artifact)) {
    if (ref.partID === undefined) continue
    const key = physicalKey(ref)
    const identities = byPhysicalPart.get(key) ?? new Map<string, Ref>()
    identities.set(referenceIdentity(ref), ref)
    byPhysicalPart.set(key, identities)
  }
  return byPhysicalPart
}

function hasStructurallyPairedTool(parts: ReturnType<typeof physicalPartReferences>, answer: Ref) {
  const group = parts.get(physicalKey(answer))
  const selected = referenceIdentity(answer)
  // A completed Question and its owner answer are exactly two distinct refs;
  // do not filter out contradictory error/opaque/reserved or displaced refs.
  if (group?.size !== 2 || !group.has(selected)) return false
  for (const [identity, ref] of group) {
    if (identity === selected) continue
    return ref.kind === "tool" && ref.status === "completed" && ref.alias?.startsWith("t") === true &&
      ref.reservedAlias === undefined && ref.reservedAnswerAlias === undefined &&
      ref.seq >= 0 && ref.seq === answer.seq && ref.custodyDigest === answer.custodyDigest
  }
  return false
}

/**
 * A display-only projection of the already session-authorized native checkpoint.
 * Never parse the summary or treat successful schema decoding as current custody,
 * authorization, or source verification. The UI calls this only at the existing
 * persisted-message / durable V2 event boundaries, not on arbitrary chat prose.
 */
export function protectedContextSnapshot(sessionID: string, checkpoint: unknown): ProtectedContextSnapshot | undefined {
  if (!record(checkpoint) || !record(checkpoint.artifact)) return
  const raw = checkpoint.artifact
  // The accepted native host already bounds these collections. Refuse oversized
  // malformed inputs before decoding; do not retain the full checkpoint in UI state.
  if (!boundedArray(raw.items, MAX_ITEMS) || !boundedArray(raw.protectedIDs, MAX_ITEMS) ||
    !boundedArray(raw.retired, MAX_ITEMS) || !boundedArray(raw.inventory, MAX_SOURCES) || !boundedArray(raw.proofRefs, MAX_SOURCES) ||
    !record(raw.now) || !boundedArray(raw.now.src, MAX_SOURCES)) return
  let referenceCount = 1 + raw.now.src.length + raw.proofRefs.length
  for (const item of [...raw.items, ...raw.retired]) {
    if (!record(item) || !boundedArray(item.src, MAX_SOURCES)) return
    referenceCount += item.src.length + 3 // exact locations (at most three)
    if (referenceCount > MAX_REFERENCE_OCCURRENCES) return
  }
  const decoded = Option.getOrUndefined(SessionWorkingMemory.decodeCheckpoint(checkpoint))
  if (!decoded) return
  const { artifact } = decoded
  if (artifact.sessionID !== sessionID || artifact.owner.sessionID !== sessionID ||
    artifact.owner.messageID !== artifact.inputID || artifact.owner.kind !== artifact.ownerKind ||
    artifact.owner.partID !== undefined || artifact.owner.seq < 0 ||
    !artifact.owner.alias?.startsWith("u") || artifact.owner.status !== "closed") return
  const ids = new Set(artifact.items.map((item) => item.id))
  const protectedIDs = new Set(artifact.protectedIDs)
  const retired = new Set(artifact.retired.map((item) => item.id))
  if (ids.size !== artifact.items.length || retired.size !== artifact.retired.length ||
    artifact.items.some((item) => retired.has(item.id) || Number(item.id.slice(1)) >= artifact.next) ||
    protectedIDs.size !== artifact.protectedIDs.length || artifact.protectedIDs.some((id) => !ids.has(id))) return

  const items: ProtectedContextSnapshot["items"][number][] = []
  let quoteBytes = 0
  let physicalParts: ReturnType<typeof physicalPartReferences> | undefined
  for (const item of artifact.items) {
    const decision = item.section === "decisions" && (item.fields.by === "user" || item.fields.by === "agreed")
    if (item.section !== "rules" && !decision) continue
    // No item inferred from a gist, unguarded agent decision, or retired receipt.
    // Only the selected exact quote and closed owner role are displayed.
    const quote = item.fields.quote
    const exact = item.exact.quote
    if (!protectedIDs.has(item.id) || !safeQuote(quote) ||
      !exact || exact.field !== "text" || exact.end - exact.start !== quote.length) return
    const source = exact.source
    if (!source.alias?.startsWith("u") || source.sessionID !== sessionID || source.status !== "closed" ||
      source.seq < 0 || source.seq > artifact.boundary.seq || (artifact.ownerKind === "human"
        ? source.kind !== "human" && source.kind !== "answer" : source.kind !== "delegator")) return
    if (source.kind === "answer") {
      if (source.partID === undefined) return
      physicalParts ??= physicalPartReferences(artifact)
      if (!hasStructurallyPairedTool(physicalParts, source)) return
    } else if (source.partID !== undefined) return
    if (!item.src.some((ref) => ref.alias === source.alias && ref.hash === source.hash &&
      ref.custodyDigest === source.custodyDigest && ref.sessionID === source.sessionID && ref.messageID === source.messageID &&
      ref.partID === source.partID && ref.seq === source.seq && ref.kind === source.kind && ref.status === source.status)) return
    const bytes = encoder.encode(quote).byteLength
    if (bytes > MAX_QUOTE_BYTES || (quoteBytes += bytes) > MAX_TOTAL_BYTES) return
    items.push(item.section === "rules"
      ? { id: item.id, section: "rules", quote }
      : { id: item.id, section: "decisions", by: item.fields.by === "agreed" ? "agreed" : "user", quote })
  }
  return { ownerKind: artifact.ownerKind, items }
}
