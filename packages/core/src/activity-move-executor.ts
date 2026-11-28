export * as ActivityMoveExecutor from "./activity-move-executor"

export type Target = Readonly<{ id: string; generation: string; identity: string }>
export type Direction = "move" | "undo"
type Reading = { state: "absent" } | { state: "present"; identity: string } | { state: "unavailable" }
type Facts = { source: Reading; destination: Reading }
type Result = { outcome: "Moved" | "Restored"; bytes: 0 } | { outcome: "Refused" | "Unknown" }

/**
 * The authority resolves both locations from durable records, never from the caller. reserve must
 * durably record Unknown and fence overlapping identities, paths and references before returning.
 * prepare must hold the exclusion preventing new claimants until release, including during undo.
 * commit must compare-and-swap the authoritative reference and settle the receipt in one durable
 * transaction. A false or uncertain commit leaves the reservation Unknown and fenced.
 */
export type Adapter = {
  reserve: (target: Target, direction: Direction) => Promise<boolean>
  prepare: (target: Target, direction: Direction) => Promise<{
    facts: Facts
    claimant: "absent" | "present" | "unknown"
    sameVolume: boolean
    mutation: () => Promise<"accepted" | "refused" | "unknown">
    release: () => Promise<void>
  }>
  reread: (target: Target, direction: Direction) => Promise<Facts>
  commit: (target: Target, direction: Direction) => Promise<boolean>
  refuse: (target: Target, direction: Direction) => Promise<void>
}

export async function execute(adapter: Adapter | undefined, target: Target, direction: Direction): Promise<Result> {
  if (!adapter) return { outcome: "Refused" }
  if (!target.id.trim() || !target.generation.trim() || !target.identity.trim()) return { outcome: "Refused" }
  const captured = { ...target }
  try {
    if (!await adapter.reserve(captured, direction)) return { outcome: "Refused" }
  } catch {
    return { outcome: "Unknown" }
  }
  try {
    const prepared = await adapter.prepare(captured, direction)
    try {
      if (prepared.claimant !== "absent" || !prepared.sameVolume || prepared.facts.source.state !== "present" ||
        prepared.facts.source.identity !== captured.identity || prepared.facts.destination.state !== "absent") {
        await adapter.refuse(captured, direction)
        return { outcome: "Refused" }
      }
      const mutation = await prepared.mutation()
      if (mutation === "refused") {
        await adapter.refuse(captured, direction)
        return { outcome: "Refused" }
      }
      if (mutation !== "accepted") return { outcome: "Unknown" }
      const facts = await adapter.reread(captured, direction)
      if (facts.source.state !== "absent" || facts.destination.state !== "present" ||
        facts.destination.identity !== captured.identity) return { outcome: "Unknown" }
      if (!await adapter.commit(captured, direction)) return { outcome: "Unknown" }
      return { outcome: direction === "move" ? "Moved" : "Restored", bytes: 0 }
    } finally {
      await prepared.release().catch(() => undefined)
    }
  } catch {
    return { outcome: "Unknown" }
  }
}
