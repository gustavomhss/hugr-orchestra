import type { AtlasFact, AtlasMemoryTask, AtlasModel } from "../atlas-model"
import type { AtlasReview } from "../atlas-types"

export type KnowledgeState = "all" | "current" | "candidate" | "drifted" | "retired" | "unknown"
export type KnowledgeFilter = { scope?: string; text?: string; state?: KnowledgeState; tier?: string; slot?: string }

export function knowledgeState(fact: AtlasFact): Exclude<KnowledgeState, "all"> {
  if (fact.retired) return "retired"
  if (fact.kind === "candidate") return "candidate"
  if (fact.drift || fact.storedFreshness === "STALE") return "drifted"
  return fact.storedFreshness === "FRESH" ? "current" : "unknown"
}

export function knowledgeAuthorityLabel(fact: AtlasFact) {
  if (fact.retired) return "orchestra.atlas.v2.fact.retiredStatus"
  if (fact.kind === "candidate") return "orchestra.atlas.v2.fact.candidate"
  if (knowledgeState(fact) === "drifted") return "orchestra.atlas.knowledge.state.drifted"
  if (fact.tier === "T2") return "orchestra.atlas.v2.fact.advisory"
  if (fact.tier === "T0" || fact.tier === "T1") return "orchestra.atlas.v2.fact.governing"
  return "orchestra.atlas.v2.fact.authorityUnknown"
}

export function knowledgeFacts(model: AtlasModel, filter: KnowledgeFilter = {}) {
  const scope = (filter.scope ?? ".").replace(/\/$/, "")
  const words = (filter.text ?? "").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return [...model.facts, ...model.candidates].filter((fact) => {
    if (scope && scope !== "." && fact.file !== scope && !fact.file.startsWith(scope + "/")) return false
    if (filter.state && filter.state !== "all" && knowledgeState(fact) !== filter.state) return false
    if (filter.tier && fact.tier !== filter.tier) return false
    if (filter.slot && fact.slot !== filter.slot) return false
    const text = [fact.claim, fact.file, fact.anchor?.qualifiedPath, fact.slot, fact.key].join(" ").toLocaleLowerCase()
    return words.every((word) => text.includes(word))
  })
}

export function knowledgeReview(model: AtlasModel, review?: AtlasReview, scope = ".") {
  const held = new Set(review?.held ?? [])
  const keys = new Set(knowledgeFacts(model, { scope }).map((fact) => fact.key))
  return {
    available: !!review && !review.unreadable,
    changed: model.facts.filter((fact) => keys.has(fact.key) && knowledgeState(fact) === "drifted"),
    candidates: model.candidates.filter((fact) => keys.has(fact.key) && !fact.retired && !held.has(fact.key)),
    held: model.candidates.filter((fact) => keys.has(fact.key) && held.has(fact.key)),
    proposals: (review?.proposals ?? [])
      .filter((proposal) => scope === "." || keys.has(proposal.nodeKey))
      .map((proposal) => ({ proposal, fact: model.byKey[proposal.nodeKey] })),
  }
}

// Only the durable native event identifies a checkpoint. A grounding ref or folder can
// be shared by several attempts and cannot establish which memory was emitted to a session.
export function memoryCheckpointKey(record: AtlasMemoryTask) {
  return record.eventId
}

export function selectedCheckpoint(records: readonly AtlasMemoryTask[], key?: string) {
  const latest = records.at(-1)
  const selected = key || latest?.eventId
  // An older record without an event id is still readable. It is never eligible for
  // origin-bound resume, and cannot be addressed through a fabricated URL identity.
  if (!selected) return { record: latest, ambiguous: false, explicit: false }
  const matches = records.filter((record) => memoryCheckpointKey(record) === selected)
  return { record: matches.length === 1 ? matches[0] : undefined, ambiguous: matches.length > 1, explicit: !!key }
}

export function nativeHistory(model: AtlasModel, member?: string, task?: string) {
  return {
    available: !!model.R.readManifest?.memory && !model.R.readManifest.memory.unreadable,
    rejected: model.R.readManifest?.memory?.rejected,
    // Keep each native stream's fold order. Independent logs do not attest a common
    // chronology; absent timestamps never become dates or session delivery receipts.
    memory: Object.entries(model.R.memory)
      .filter(([id]) => !member || id === member)
      .map(([id, records]) => ({
        member: id,
        records: records.filter((record) => !task || memoryTaskId(record.entry) === task).toReversed(),
      }))
      .filter((stream) => stream.records.length),
    orientation: member || task ? [] : model.R.orientation.toReversed(),
  }
}

export function memoryTaskId(entry: unknown) {
  if (!entry || typeof entry !== "object" || !("taskId" in entry)) return undefined
  return typeof entry.taskId === "string" ? entry.taskId : undefined
}
