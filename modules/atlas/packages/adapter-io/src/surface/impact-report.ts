import { nodeHashOfPath, ownImpact } from "@atlas/index"
import type { Axes, IndexNode } from "@atlas/index"
import { readDigest } from "./read-source.js"
import type { AtlasFact } from "./types.js"
import type { AtlasCoverage, AtlasReadOperation } from "./types-read.js"
import type {
  AtlasImpactChange,
  AtlasImpactDiffRead,
  AtlasImpactInclusion,
  AtlasImpactInput,
  AtlasImpactReport,
  AtlasImpactSide,
  AtlasImpactWitness,
} from "./types-impact.js"
import type { ImpactRevision } from "./impact-revision.js"
import { impactOrientation } from "./impact-orientation.js"

type Spatial = { readonly node: IndexNode; readonly parent: string | null }
type FactChange = { readonly fact: AtlasFact; readonly side: AtlasImpactSide; readonly change: AtlasImpactChange }
type DeltaWitness = Extract<AtlasImpactWitness, { readonly kind: "delta" }>

/** ownImpact owns the native delta/closure. Explanation paths are derived on each side separately. */
export function impactReport(
  input: AtlasImpactInput,
  base: ImpactRevision,
  head: ImpactRevision,
  captureDiff: (paths: readonly string[]) => AtlasImpactDiffRead,
): AtlasImpactReport {
  const sides = { base, head }
  const spatial = { base: spatialMap(base.axes.spatial), head: spatialMap(head.axes.spatial) }
  const changedFacts = factChanges(base, head)
  const knowledgeChangedUnits = unique(changedFacts.map((item) => factAnchor(item.fact) || item.fact.key))
  const native = ownImpact({
    before: base.axes,
    after: head.axes,
    baseSnapshot: base.manifest.manifestId,
    headSnapshot: head.manifest.manifestId,
    knowledgeChangedUnits,
  })
  const paths = unique([...base.entries.keys(), ...head.entries.keys()])
  const byHash = new Map(paths.map((path) => [String(nodeHashOfPath(path)), path]))
  const relations = relationChanges(base.axes, head.axes, byHash)
  const changed = unique([
    ...paths.filter(
      (path) =>
        base.entries.get(path)?.oid !== head.entries.get(path)?.oid ||
        base.entries.get(path)?.mode !== head.entries.get(path)?.mode,
    ),
    ...native.changedUnits.filter((path) => base.entries.has(path) || head.entries.has(path)),
  ]).filter((path) => within(path, input.scope))
  const inclusions = new Map<string, AtlasImpactInclusion>()
  const include = (value: Omit<AtlasImpactInclusion, "id" | "manifestId" | "coverageRef">) => {
    const manifestId = sides[value.revisionSide].manifest.manifestId
    const inclusion = { ...value, manifestId, coverageRef: manifestId }
    const id = readDigest(inclusion)
    inclusions.set(id, { ...inclusion, id })
  }
  for (const origin of changed) {
    const before = base.entries.get(origin)
    const after = head.entries.get(origin)
    const change = !before
      ? "added"
      : !after
        ? "removed"
        : before.oid !== after.oid || before.mode !== after.mode
          ? "modified"
          : "relation"
    const witness: DeltaWitness = {
      kind: "delta",
      change,
      path: origin,
      before: before?.oid ?? null,
      after: after?.oid ?? null,
      source: change === "relation" ? "native-dependency-delta" : "git-tree",
      relationChanges: relations.filter((edge) => edge.from === origin || edge.to === origin),
    }
    for (const side of ["base", "head"] as const) {
      if (!sides[side].entries.has(origin)) continue
      include({
        subjectRef: origin,
        subjectKind: "code",
        originRef: origin,
        originKind: "code",
        layer: "code",
        cause: change === "removed" ? "removal" : "direct-change",
        revisionSide: side,
        witness,
      })
      for (const path of consumerPaths(sides[side].axes, origin, byHash)) {
        include({
          subjectRef: path[0]!,
          subjectKind: "code",
          originRef: origin,
          originKind: "code",
          layer: "code",
          cause: "reverse-dependency",
          revisionSide: side,
          witness: {
            kind: "path",
            nodes: path,
            edges: path
              .slice(0, -1)
              .map((from, index) => ({ from, to: path[index + 1]!, relation: "depends-on", source: "code-index" })),
          },
        })
      }
    }
  }
  for (const item of changedFacts.filter((item) => within(factAnchor(item.fact), input.scope))) {
    include({
      subjectRef: item.fact.key,
      subjectKind: "fact",
      originRef: item.fact.key,
      originKind: "fact",
      layer: "knowledge",
      cause: "knowledge-change",
      revisionSide: item.side,
      witness: {
        kind: "fact",
        factId: item.fact.key,
        version: item.fact.hash,
        anchor: factAnchor(item.fact),
        change: item.change,
        source: "projection",
      },
    })
  }
  // A versioned fact attached to reached code needs inspection. It is not a claim that the fact was invalidated.
  const codeInclusions = [...inclusions.values()].filter((item) => item.layer === "code")
  for (const item of codeInclusions) {
    for (const fact of sides[item.revisionSide].facts.filter((fact) => factAnchor(fact) === item.subjectRef)) {
      include({
        subjectRef: fact.key,
        subjectKind: "fact",
        originRef: item.originRef,
        originKind: "code",
        layer: "knowledge",
        cause: "knowledge-change",
        revisionSide: item.revisionSide,
        witness: {
          kind: "fact",
          factId: fact.key,
          version: fact.hash,
          anchor: factAnchor(fact),
          change: "anchor-change",
          source: "projection",
        },
      })
    }
  }
  // Composition is read from the native spatial tree, never relabeled as code consumption.
  for (const item of [...inclusions.values()]) {
    const child = item.witness.kind === "fact" ? item.witness.anchor : item.subjectRef
    const chain = ancestors(spatial[item.revisionSide], child)
    chain.forEach((subjectRef, index) =>
      include({
        subjectRef,
        subjectKind: "code",
        originRef: item.originRef,
        originKind: item.originKind,
        layer: item.layer,
        cause: "composition-ancestor",
        revisionSide: item.revisionSide,
        witness: { kind: "composition", child, ancestors: chain.slice(0, index + 1), rule: "native-spatial-ancestor" },
      }),
    )
  }
  const orientation = impactOrientation(
    sides,
    [...inclusions.values()].sort((a, b) => a.id.localeCompare(b.id)),
  )
  const all = [...inclusions.values(), ...orientation.inclusions].sort((a, b) => a.id.localeCompare(b.id))
  const diff = captureDiff(
    changed.filter(
      (path) =>
        base.entries.get(path)?.oid !== head.entries.get(path)?.oid ||
        base.entries.get(path)?.mode !== head.entries.get(path)?.mode,
    ),
  )
  const coverage = {
    base: sideCoverage(
      base.coverage,
      all.filter((item) => item.revisionSide === "base"),
    ),
    head: sideCoverage(
      head.coverage,
      all.filter((item) => item.revisionSide === "head"),
    ),
  }
  const operation: AtlasReadOperation = {
    kind: "impact:compare",
    scope: input.scope,
    granularity: "file",
    relations: ["contains", "depends-on"],
    direction: "dependents",
    maxDepth: null,
    quantifier: null,
    predicates: { base: base.revision, head: head.revision, originsWithin: input.scope },
    policy: {
      accessContextId: base.coverage.universe.accessContextId,
      knowledge: "committed-promoted-projection",
      witnesses: "one-path-per-side",
      orientation: "historical-native-own-and-memory",
    },
  }
  const contextRead = unavailableContext()
  const result = {
    state: "ok" as const,
    operation,
    revisions: { base: base.revision, head: head.revision },
    manifests: { base: base.manifest, head: head.manifest },
    coverage: { ...coverage, comparison: comparisonCoverage(coverage.base, coverage.head, all, native.coverage) },
    primitiveCoverage: native.coverage,
    delta: {
      changedUnits: changed,
      removedUnits: native.removedUnits.filter((unit) => within(unit, input.scope)),
      knowledgeChangedUnits: knowledgeChangedUnits.filter((unit) => within(unit, input.scope)),
      nativeChangedBuckets: native.delta.changedBuckets,
    },
    nodes: unique([...spatial.base.keys(), ...spatial.head.keys()]).map((id) => ({
      id,
      kind:
        id === "."
          ? ("repo" as const)
          : base.entries.has(id) || head.entries.has(id)
            ? ("file" as const)
            : ("directory" as const),
      path: id,
      label: id === "." ? "." : id.slice(id.lastIndexOf("/") + 1),
      base: spatial.base.has(id),
      head: spatial.head.has(id),
    })),
    facts: (["base", "head"] as const).flatMap((side) =>
      sides[side].facts
        .filter((fact) =>
          all.some((item) => item.revisionSide === side && item.subjectKind === "fact" && item.subjectRef === fact.key),
        )
        .map((fact) => ({
          id: fact.key,
          version: fact.hash,
          anchor: factAnchor(fact),
          claim: fact.claim,
          revisionSide: side,
          manifestId: sides[side].manifest.manifestId,
        })),
    ),
    hostManifest: null,
    layerReads: {
      orientation: orientation.layerRead,
      context: contextRead,
    },
    orientations: orientation.orientations,
    deliveries: [],
    inclusions: all,
    diffs: diff.diffs,
    diffPresentation: diff.diffPresentation,
    evidenceRefs: [
      base.manifest.manifestId,
      head.manifest.manifestId,
      orientation.layerRead.id,
      contextRead.id,
      ...orientation.orientations.map((item) => item.id),
      ...all.map((item) => item.id),
    ],
    unavailableLayers:
      orientation.layerRead.state === "unreadable" ? (["orientation", "context"] as const) : (["context"] as const),
    limitations: unique([
      ...coverage.base.reasons.map((reason) => `base:${reason}`),
      ...coverage.head.reasons.map((reason) => `head:${reason}`),
      ...diff.limitations,
      ...orientation.layerRead.limitations,
      "context-delivery-history-unavailable",
      "temporary-index-artifacts-not-retained",
    ]),
  }
  return { ...result, executionId: input.executionId, resultId: readDigest(result) }
}

function unavailableContext() {
  const read = {
    sourceManifestIds: [],
    state: "unavailable" as const,
    enumerated: false,
    scanned: null,
    matched: 0,
    limitations: ["context-delivery-history-unavailable"],
  }
  return { ...read, id: readDigest(read) }
}

function spatialMap(root: IndexNode): ReadonlyMap<string, Spatial> {
  const result = new Map<string, Spatial>()
  const visit = (node: IndexNode, parent: string | null) => {
    result.set(node.key, { node, parent })
    node.children.forEach((child) => visit(child, node.key))
  }
  visit(root, null)
  return result
}

function ancestors(spatial: ReadonlyMap<string, Spatial>, child: string): readonly string[] {
  const result: string[] = []
  for (
    let parent = spatial.get(child)?.parent;
    parent !== undefined && parent !== null;
    parent = spatial.get(parent)?.parent
  )
    result.push(parent)
  return result
}

/** BFS retains a predecessor in this side only. There is deliberately no graph formed by unioning revisions. */
function consumerPaths(
  axes: Axes,
  origin: string,
  byHash: ReadonlyMap<string, string>,
): readonly (readonly string[])[] {
  const incoming = new Map<string, Set<string>>()
  for (const edge of axes.edges) {
    if (edge.kind !== "resolved" || edge.to === null) continue
    const from = byHash.get(String(edge.from))
    const to = byHash.get(String(edge.to))
    if (!from || !to || from === to) continue
    incoming.set(to, (incoming.get(to) ?? new Set<string>()).add(from))
  }
  const predecessor = new Map<string, string | null>([[origin, null]])
  const queue = [origin]
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const dependency = queue[cursor]!
    for (const consumer of [...(incoming.get(dependency) ?? [])].sort()) {
      if (predecessor.has(consumer)) continue
      predecessor.set(consumer, dependency)
      queue.push(consumer)
    }
  }
  return queue.slice(1).map((consumer) => {
    const path = [consumer]
    for (let next = predecessor.get(consumer); next !== undefined && next !== null; next = predecessor.get(next))
      path.push(next)
    return path
  })
}

function relationChanges(
  before: Axes,
  after: Axes,
  byHash: ReadonlyMap<string, string>,
): DeltaWitness["relationChanges"] {
  const key = (edge: Axes["edges"][number]) => readDigest(edge)
  const base = new Set(before.edges.map(key))
  const head = new Set(after.edges.map(key))
  return (["base", "head"] as const).flatMap((side) =>
    (side === "base" ? before : after).edges
      .filter((edge) => !(side === "base" ? head : base).has(key(edge)))
      .flatMap((edge) => {
        const from = byHash.get(String(edge.from))
        const to = edge.to === null ? null : byHash.get(String(edge.to))
        return from && to !== undefined
          ? [
              {
                from,
                to,
                kind: edge.kind,
                revisionSide: side,
                change: side === "base" ? ("removed" as const) : ("added" as const),
              },
            ]
          : []
      }),
  )
}

function factChanges(base: ImpactRevision, head: ImpactRevision): readonly FactChange[] {
  if (base.knowledgeState === "unreadable" || head.knowledgeState === "unreadable") return []
  const before = new Map(base.facts.map((fact) => [fact.key, fact]))
  const after = new Map(head.facts.map((fact) => [fact.key, fact]))
  return unique([...before.keys(), ...after.keys()]).flatMap((id): FactChange[] => {
    const left = before.get(id)
    const right = after.get(id)
    if (!left) return right ? [{ fact: right, side: "head", change: "added" }] : []
    if (!right) return [{ fact: left, side: "base", change: "removed" }]
    if (left.hash === right.hash && factAnchor(left) === factAnchor(right) && left.supersededBy === right.supersededBy)
      return []
    return [
      { fact: left, side: "base", change: "modified" },
      { fact: right, side: "head", change: "modified" },
    ]
  })
}

function factAnchor(fact: AtlasFact): string {
  return (fact.anchor?.qualifiedPath || fact.file).split("::")[0] ?? ""
}

function sideCoverage(coverage: AtlasCoverage, inclusions: readonly AtlasImpactInclusion[]): AtlasCoverage {
  return {
    ...coverage,
    traversal: {
      ...coverage.traversal,
      reached: new Set(inclusions.map((item) => `${item.subjectKind}:${item.subjectRef}`)).size,
    },
    presentation: { returned: inclusions.length, aggregated: 0, omitted: 0, paginated: false },
  }
}

function comparisonCoverage(
  base: AtlasCoverage,
  head: AtlasCoverage,
  inclusions: readonly AtlasImpactInclusion[],
  primitive: AtlasImpactReport["primitiveCoverage"],
): AtlasCoverage {
  const sum = (field: keyof AtlasCoverage["extraction"]) =>
    Number(base.extraction[field]) + Number(head.extraction[field])
  return {
    classification:
      base.classification === "complete" && head.classification === "complete" && primitive === "COMPLETE"
        ? "complete"
        : "partial",
    universe: { ...base.universe, revisions: [...base.universe.revisions, ...head.universe.revisions] },
    extraction: {
      trackedFiles: sum("trackedFiles"),
      indexedFiles: sum("indexedFiles"),
      unindexedFiles: sum("unindexedFiles"),
      unsupportedFiles:
        base.extraction.unsupportedFiles === null || head.extraction.unsupportedFiles === null
          ? null
          : sum("unsupportedFiles"),
      failedArtifacts: sum("failedArtifacts"),
      unresolvedReferences: sum("unresolvedReferences"),
      dynamicReferences: sum("dynamicReferences"),
      unmappedReferences: sum("unmappedReferences"),
      sourceRevisionKnown: base.extraction.sourceRevisionKnown && head.extraction.sourceRevisionKnown,
    },
    traversal: {
      direction: "dependents",
      maxDepth: null,
      reached: new Set(inclusions.map((item) => `${item.subjectKind}:${item.subjectRef}`)).size,
      completed: true,
      reason: null,
    },
    presentation: { returned: inclusions.length, aggregated: 0, omitted: 0, paginated: false },
    reasons: unique([
      ...base.reasons,
      ...head.reasons,
      ...(primitive === "UNDER_APPROX" ? ["native-impact-under-approximation"] : []),
    ]),
  }
}

function within(path: string, scope: string): boolean {
  return scope === "." || path === scope || path.startsWith(`${scope}/`)
}
function unique(values: readonly string[]): string[] {
  return [...new Set(values)].sort()
}
