import { readDigest } from "./read-source.js"
import type { ImpactRevision } from "./impact-revision.js"
import type {
  AtlasImpactInclusion,
  AtlasImpactLayerRead,
  AtlasImpactOrientation,
  AtlasImpactSide,
} from "./types-impact.js"
import type { ImpactOrientationSource } from "./impact-orientation-types.js"

/** Add only declared, frozen source links. Spatial ancestors and prose are not orientation dependencies. */
export function impactOrientation(
  sides: { readonly base: ImpactRevision; readonly head: ImpactRevision },
  reached: readonly AtlasImpactInclusion[],
) {
  const candidates = (["base", "head"] as const)
    .flatMap((revisionSide) =>
      sides[revisionSide].orientation.sources.map((source) => {
        const value = { ...source.value, revisionSide, manifestId: sides[revisionSide].manifest.manifestId }
        return { source, orientation: { ...value, id: readDigest(value) } }
      }),
    )
    .sort((a, b) => a.orientation.id.localeCompare(b.orientation.id))
  const selected = new Map<string, AtlasImpactOrientation>()
  const inclusions: AtlasImpactInclusion[] = []
  const seen = new Set<string>()
  const include = (
    candidate: (typeof candidates)[number],
    via: AtlasImpactInclusion,
    ref: ImpactOrientationSource["refs"][number],
  ) => {
    const orientation = candidate.orientation
    // One deterministic witness per orientation and change origin also bounds explicit composition cycles.
    const key = readDigest([orientation.id, via.originKind, via.originRef])
    if (seen.has(key)) return
    seen.add(key)
    selected.set(orientation.id, orientation)
    const value: Omit<AtlasImpactInclusion, "id"> = {
      subjectRef: orientation.id,
      subjectKind: orientation.kind,
      originRef: via.originRef,
      originKind: via.originKind,
      layer: "orientation",
      cause: "orientation-composition",
      manifestId: orientation.manifestId,
      revisionSide: orientation.revisionSide,
      coverageRef: orientation.manifestId,
      witness: {
        kind: "orientation",
        orientationRef: orientation.id,
        viaInclusionId: via.id,
        relation: ref.relation,
        sourceRef: ref.id,
        sourceVersion: ref.version,
      },
    }
    inclusions.push({ ...value, id: readDigest(value) })
  }
  for (const candidate of candidates) {
    for (const via of reached.filter(
      (item) => item.revisionSide === candidate.orientation.revisionSide && item.cause !== "composition-ancestor",
    )) {
      for (const ref of candidate.source.refs) {
        if (ref.kind === "fact" && via.subjectKind === "fact" && via.subjectRef === ref.id) include(candidate, via, ref)
        if (ref.kind !== "code" || via.layer !== "code" || via.subjectKind !== "code") continue
        const path = ref.id.split("::")[0]!
        const canonical =
          path === "." ||
          (path.length > 0 &&
            !path.includes("\\") &&
            !path.includes("\0") &&
            path.split("/").every((part) => part !== "" && part !== "." && part !== ".."))
        if (
          canonical &&
          (path === via.subjectRef ||
            (ref.descendants === true && (path === "." || via.subjectRef.startsWith(`${path}/`))))
        )
          include(candidate, via, ref)
      }
    }
  }
  for (let cursor = 0; cursor < inclusions.length; cursor++) {
    const via = inclusions[cursor]!
    const child = selected.get(via.subjectRef)!
    if (child.kind !== "own-pack") continue
    for (const candidate of candidates.filter((item) => item.orientation.revisionSide === via.revisionSide)) {
      for (const ref of candidate.source.refs.filter((item) => item.kind === "own-pack" && item.id === child.nativeId))
        include(candidate, via, ref)
    }
  }
  const captures = [sides.base.orientation, sides.head.orientation]
  const scanned = captures.reduce((sum, capture) => sum + capture.scanned, 0)
  const unreadable = captures.some((capture) => capture.unreadable)
  const partial = captures.some((capture) => capture.partial)
  const state =
    unreadable && scanned === 0 ? "unreadable" : partial ? "partial" : scanned === 0 ? "absent" : "available"
  const read = {
    sourceManifestIds: [sides.base.manifest.manifestId, sides.head.manifest.manifestId],
    state,
    enumerated: !unreadable,
    scanned,
    matched: selected.size,
    limitations: (["base", "head"] as const).flatMap((side: AtlasImpactSide) =>
      sides[side].orientation.limitations.map((limitation) => `${side}:${limitation}`),
    ),
  } satisfies Omit<AtlasImpactLayerRead, "id">
  const layerRead = { ...read, id: readDigest(read) }
  const finalIds = new Map<string, string>()
  // Closure was appended in BFS order. Each orientation predecessor is already translated here;
  // code/fact predecessors retain their original IDs. The read ID contains counts, not inclusion IDs.
  const identified = inclusions.map((inclusion) => {
    const { id: previousId, ...value } = inclusion
    if (value.witness.kind !== "orientation") throw new Error("orientation-witness-required")
    const next = {
      ...value,
      coverageRef: layerRead.id,
      witness: {
        ...value.witness,
        viaInclusionId: finalIds.get(value.witness.viaInclusionId) ?? value.witness.viaInclusionId,
      },
    }
    const id = readDigest(next)
    finalIds.set(previousId, id)
    return { ...next, id }
  })
  return {
    orientations: candidates.map((candidate) => candidate.orientation),
    inclusions: identified,
    layerRead,
  }
}
