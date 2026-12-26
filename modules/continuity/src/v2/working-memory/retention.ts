import type { PriorAnchor, SourceRef, SourceWitness, WorkingMemoryArtifact } from "./types"
import { canonicalEqual, require } from "./protocol"
import { canonicalRefs, questionPair, sourceRef, type Context } from "./witness"

type EvidenceRecord = Pick<WorkingMemoryArtifact, "owner" | "items" | "now" | "retired" | "inventory" | "boundary">
function activeRefs(artifact: EvidenceRecord): SourceRef[] {
  return canonicalRefs([...artifact.now.src, ...artifact.items.flatMap((item) =>
    [...item.src, ...Object.values(item.exact).map((location) => { require(location, "invalid-evidence"); return location.source })])])
}
function recordRefs(artifact: EvidenceRecord): SourceRef[] {
  return canonicalRefs([artifact.owner, ...activeRefs(artifact),
    ...artifact.retired.flatMap((receipt) => [...receipt.src, ...(receipt.quote ? [receipt.quote.source] : [])])])
}
/** Exact bounded old witness request; proof-only companions are not thereby producer-citable. */
export function retainedReferences(artifact: WorkingMemoryArtifact): SourceRef[] {
  return canonicalRefs([...recordRefs(artifact), ...artifact.proofRefs])
}
function inventoryRefs(artifact: WorkingMemoryArtifact): SourceRef[] {
  const refs = new Map(retainedReferences(artifact).map((ref) => [ref.alias!, ref]))
  return artifact.inventory.map((entry) => {
    const ref = refs.get(entry.src)
    require(ref, "invalid-inventory")
    return ref
  })
}
/** Structural checks need historical owner and retirement evidence. They do not expose aliases. */
export function validationReferences(artifact: WorkingMemoryArtifact): SourceRef[] {
  return canonicalRefs([...recordRefs(artifact), ...inventoryRefs(artifact)]).filter((ref) => ref.seq <= artifact.boundary.seq)
}
/** Only aliases actually shown in active items, Now, or live inventory may carry into production. */
export function visibleReferences(artifact: WorkingMemoryArtifact): SourceRef[] {
  return canonicalRefs([...activeRefs(artifact), ...inventoryRefs(artifact)]).filter((ref) => ref.seq <= artifact.boundary.seq)
}
/** Persist only additional locators, not a duplicate of the exact fields and active citations. */
export function proofReferences(artifact: EvidenceRecord, context: Context): SourceRef[] {
  const core = recordRefs(artifact)
  const inventory = artifact.inventory.map((entry) => {
    const source = context.sources.get(entry.src)
    require(source, "invalid-inventory")
    return sourceRef(source)
  })
  const refs = canonicalRefs([...core, ...inventory])
  const proof = [...inventory]
  const answers = new Map(context.covered.flatMap((source) => source.kind === "answer" ? [[source.answerOf!, source] as const] : []))
  for (const ref of refs) {
    if (ref.seq > artifact.boundary.seq) continue
    const source = context.witnesses.get(ref.alias!)
    require(source && canonicalEqual(sourceRef(source), ref), "invalid-evidence")
    if (source.kind === "answer" || source.answerText !== undefined) {
      const companion = source.kind === "answer" ? context.witnesses.get(source.answerOf!) : answers.get(source.alias!)
      require(companion && (source.kind === "answer" ? questionPair(companion, source) : questionPair(source, companion)), "invalid-source")
      proof.push(sourceRef(companion))
    }
  }
  const existing = new Set(core.map((ref) => ref.alias))
  return canonicalRefs(proof).filter((ref) => !existing.has(ref.alias))
}
export function workingMemoryAnchor(artifact: WorkingMemoryArtifact): PriorAnchor {
  return { sessionID: artifact.sessionID, inputID: artifact.inputID, ownerKind: artifact.ownerKind, owner: artifact.owner,
    boundary: artifact.boundary, coverage: artifact.coverage, seal: artifact.seal }
}
export function exactWitnesses(refs: readonly SourceRef[], rows: readonly SourceWitness[]): SourceWitness[] {
  const byAlias = new Map(rows.flatMap((row) => row.alias === undefined ? [] : [[row.alias, row] as const]))
  return refs.map((ref) => {
    const row = byAlias.get(ref.alias!)
    require(row && canonicalEqual(sourceRef(row), ref), "invalid-evidence")
    return row
  })
}
