/** A single-file log from before the tree. Read, never appended. */
export const legacyLogPath = (repoPath: string, log: LegacyLog): string => join(atlasDir(repoPath), `${log}.jsonl`)

export const projectLogPath = (repoPath: string, log: ProjectLog): string =>
  join(atlasDir(repoPath), "project", `${log}.jsonl`)

END_LITERAL BI05-L024-L036

BEGIN_LITERAL BI06-L011-L022
{"id":"BI06-L011-L022","source_id":"BI06","lines_1based_inclusive":[11,22],"source_span":[808,1112],"bytes":304,"sha256":"f7736b82e400a7d689402d8db196aa7ac5e89a2c96921b4706b3af73ddc77a79"}

import { id, canonicalForm, asNodeKey } from "@atlas/kernel"
import type { Node, Event } from "@atlas/kernel"
import type { Hash, StructRef } from "@atlas/contracts"
import type {
  Awareness,
  AwarenessApi,
  AwarenessFacet,
  Memoized,
  AssemblyReceipt,
  MemoizeApi,
  MemberId,
} from "./types.js"

END_LITERAL BI06-L011-L022

BEGIN_LITERAL BI06-L027-L028
{"id":"BI06-L027-L028","source_id":"BI06","lines_1based_inclusive":[27,28],"source_span":[1455,1650],"bytes":195,"sha256":"07ffa716c7be207caffb84a11a8acdff23723f1be023d772443b586a818ea663"}

export type FacetName = "mission" | "constitution" | "terrain" | "ontology" | "taste"
export const FACET_ORDER: readonly FacetName[] = ["mission", "constitution", "terrain", "ontology", "taste"]

END_LITERAL BI06-L027-L028

BEGIN_LITERAL BI06-L244-L281
{"id":"BI06-L244-L281","source_id":"BI06","lines_1based_inclusive":[244,281],"source_span":[11175,12668],"bytes":1493,"sha256":"cb0c9083d4772b444d22e5a34cd22bb48c7dfe77acc87b462bf88afd8e6d8a4c"}

export function makeAwarenessMemo(): AwarenessMemo {
  const cache = new Map<FacetName, { readonly key: string; readonly facet: AwarenessFacet }>()
  let assembleCount = 0

  function assemble(root: Node): Memoized<Awareness> {
    assembleCount++
    const facets = facetsOf(root)
    let reRolls = 0
    let driftChecks = 0
    const out = {} as Record<FacetName, AwarenessFacet>
    for (const name of FACET_ORDER) {
      const entry = facets[name]
      const key = sourceKey(entry)
      const hit = cache.get(name)
      if (hit !== undefined && hit.key === key) {
        out[name] = hit.facet // cache hit: no re-roll, no per-node@sha drift-check
        continue
      }
      driftChecks++ // the source subtree hash was compared (a drift-check ran)
      reRolls++ // and the facet re-rolled
      const moved = hit !== undefined // a prior, DIFFERENT hash ⇒ the source moved ⇒ served drifted
      const facet = rollFacet(name, entry, moved)
      cache.set(name, { key, facet })
      out[name] = facet
    }
    const value = out as Awareness
    guardCap(value)
    return { value, receipt: { key: id(value), reRolls, driftChecks } }
  }

  function assembleForWave(seats: readonly MemberId[], root: Node): WaveAssembly {
    const before = assembleCount
    const { value, receipt } = assemble(root) // ONE assembly, shared across every seat
    return { awareness: value, receipt, assemblies: assembleCount - before, seats }
  }

  return { assemble, assembleForWave }
}

END_LITERAL BI06-L244-L281

BEGIN_LITERAL BI07-L037-L037
{"id":"BI07-L037-L037","source_id":"BI07","lines_1based_inclusive":[37,37],"source_span":[3147,3195],"bytes":48,"sha256":"2b9c403424f4a58ed55f73878a3bc3cf5aacef2ba70d947eabfd50b7bc079c3d"}

import type { NodeKey } from "@atlas/contracts"

END_LITERAL BI07-L037-L037

BEGIN_LITERAL BI07-L083-L083
{"id":"BI07-L083-L083","source_id":"BI07","lines_1based_inclusive":[83,83],"source_span":[5902,5933],"bytes":31,"sha256":"f06656316e32b3b5823503e1a25f4bcf0c82f4a19c8eaf35e0a60fd546531076"}

export const USE_THRESHOLD = 8

END_LITERAL BI07-L083-L083

BEGIN_LITERAL BI07-L099-L111
{"id":"BI07-L099-L111","source_id":"BI07","lines_1based_inclusive":[99,111],"source_span":[6822,7430],"bytes":608,"sha256":"5b31e108b98d97328def928239674ebb441fdd40553f29cf0f86469c4adefc5e"}

export type Calibrate = (observedHits: number) => number

/**
 * The injected lower-layer seams (build-ahead). None is recomputed here.
 *   - `servedSet`  — the current served/pack snapshot (produce/router-owned); the decay pass iterates it.
 *   - `archive`    — the CAS archive sink (KNOW-12); decay hands a decayed node-id here. Never deletes.
 *   - `calibrate`  — the parametric door-2 `f(hits)` (OPEN-DEFINE); applied to observed hits.
 */
export interface HitsDeps {
  readonly servedSet: () => Iterable<NodeKey>
  readonly archive: (nodeKey: NodeKey) => void
  readonly calibrate: Calibrate
}

END_LITERAL BI07-L099-L111

BEGIN_LITERAL BI07-L151-L210
{"id":"BI07-L151-L210","source_id":"BI07","lines_1based_inclusive":[151,210],"source_span":[9966,12724],"bytes":2758,"sha256":"96efcfc0644c418007097e37f423930b820f4d40e014ac5122cf383f911604ee"}

export function bindHits(deps: HitsDeps): BoundHits {
  const ledger = new Map<NodeKey, number>() // nodeKey → observed hits in the current window
  const decayed = new Set<NodeKey>() // decayed node-ids, archived in CAS, re-spawnable
  const sealed = new Set<NodeKey>() // USE-OR-SEAL: human ratify-token endorsements (INV-AUTH-16c)
  let window = 0 // logical ledger event-count (monotone), never wall-clock

  const observedHits = (nodeId: NodeKey): number => ledger.get(nodeId) ?? 0

  const logHit = (nodeId: NodeKey): LedgerEntry => {
    if (typeof nodeId !== "string" || nodeId.length === 0) {
      throw new TypeError("hits.logHit: malformed node-id") // fail-closed on malformed input
    }
    window += 1 // append-only ledger event advances the window position
    // KNOW-17d re-entry: a decayed (archived) fact re-enters the served set on a later hit.
    decayed.delete(nodeId)
    const hits = observedHits(nodeId) + 1
    ledger.set(nodeId, hits)
    return { nodeKey: nodeId, hits, window }
  }

  const seal = (nodeId: NodeKey): void => {
    if (typeof nodeId !== "string" || nodeId.length === 0) {
      throw new TypeError("hits.seal: malformed node-id") // fail-closed on malformed input
    }
    sealed.add(nodeId) // a seal is evidence, not a ledger event — the window does NOT advance
  }

  const servedClass = (nodeId: NodeKey): ServedClass => {
    if (typeof nodeId !== "string" || nodeId.length === 0) {
      throw new TypeError("hits.servedClass: malformed node-id") // fail-closed on malformed input
    }
    // ONE of two sufficient evidences rises the node (INV-AUTH-16): the fixed counter (REQ-AUTH-16b)
    // reaching `USE_THRESHOLD`, or a human seal (REQ-AUTH-16c). Anything else stays advisory (REQ-16d).
    if (sealed.has(nodeId)) return "governing"
    return observedHits(nodeId) >= USE_THRESHOLD ? "governing" : "advisory"
  }

  const decay = (cfg: DecayConfig): { readonly decayed: readonly NodeKey[]; readonly retained: readonly NodeKey[] } => {
    if (!Number.isFinite(cfg.window) || cfg.window < 0) {
      throw new TypeError("hits.decay: malformed decay window") // fail-closed on malformed config
    }
    const out: NodeKey[] = []
    const kept: NodeKey[] = []
    for (const nodeId of deps.servedSet()) {
      if (observedHits(nodeId) === 0) {
        // KNOW-17c: 0 hits in window ⇒ archived to CAS (never deleted), dropped from the served set.
        deps.archive(nodeId)
        decayed.add(nodeId)
        out.push(nodeId)
      } else {
        kept.push(nodeId)
      }
    }
    return { decayed: out, retained: kept }
  }

  const door2Threshold = (nodeId: NodeKey): number => deps.calibrate(observedHits(nodeId))

  return { logHit, decay, door2Threshold, seal, servedClass }
}

END_LITERAL BI07-L151-L210

BEGIN_LITERAL BI08-L041-L042
{"id":"BI08-L041-L042","source_id":"BI08","lines_1based_inclusive":[41,42],"source_span":[3692,3835],"bytes":143,"sha256":"ce716bfd2d2b2fd3d1b62f553538e92c8bf6e4ac40afb5ee0234b1b500f040b3"}

import { bindHits, currentNodes, isRetired } from "@atlas/knowledge"
import type { BoundHits, GroundedFact, HitsDeps } from "@atlas/knowledge"

END_LITERAL BI08-L041-L042

BEGIN_LITERAL BI08-L140-L142
{"id":"BI08-L140-L142","source_id":"BI08","lines_1based_inclusive":[140,142],"source_span":[8219,8515],"bytes":296,"sha256":"9a9ff9c5aa58f5b231870a7d4b108518684b39f08f4ce70f2c12948e208161cd"}

export function durableHits(path: string, deps: HitsDeps): ServedHits {
  const sealed = new Set<NodeKey>() // a seal is evidence the caller attests per process, not a log event
  const state = { size: -1, events: [] as readonly HitsEvent[], ledger: bindHits(deps), decayed: new Set<NodeKey>() }

END_LITERAL BI08-L140-L142

END UNIT B1.BOUNDED-INITIALIZERS — preparation only; no dispatch or decision asserted.
