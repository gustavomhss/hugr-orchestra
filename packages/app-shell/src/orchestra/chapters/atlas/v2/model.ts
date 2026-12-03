import type { ATLAS_WORKSPACE_COPY } from "@/i18n/orchestra-chapters/atlas-workspace"
import type { AtlasFact, AtlasModel } from "../atlas-model"
import type { AtlasOutput, AtlasSnapshot } from "../atlas-types"
import type {
  AtlasCoverageView,
  AtlasExplorerNode,
  AtlasObjectDetail,
  AtlasOwnershipDocumentProps,
  AtlasReadView,
  AtlasSourceReference,
} from "./types"

type Translate = (key: keyof typeof ATLAS_WORKSPACE_COPY, values?: Record<string, string | number>) => string
type Catalog = NonNullable<AtlasSnapshot["catalog"]>
type CatalogNode = Catalog["nodes"][number]

// This adapter only projects the server's catalogue. It never derives the existence of code from facts.
export function createWorkspaceModel(model: AtlasModel, t: Translate) {
  if (!model.R.catalog || !model.R.readManifest || model.R.catalog.manifestId !== model.R.readManifest.manifestId)
    return
  const catalog = model.R.catalog
  const manifest = model.R.readManifest
  const knowledgeAvailable = manifest.knowledge?.projection.state === "available"
  const native = new Map(catalog.nodes.map((node) => [node.id, node]))
  const children = new Map<string, string[]>()
  const facts = new Map<string, AtlasFact[]>()
  const fileOccurrences = new Map<string, number>()
  const filesByParent = new Map<string, number>()
  let reverse: Map<string, string[]> | undefined
  const dependencies = catalog.edges.filter((edge) => edge.relation === "depends-on")
  for (const node of catalog.nodes) {
    if (node.parentId !== null) append(children, node.parentId, node.id)
    if (node.kind !== "file") continue
    fileOccurrences.set(node.id, (fileOccurrences.get(node.id) ?? 0) + 1)
    const parent = native.get(node.id)!.parentId
    if (parent !== null) filesByParent.set(parent, (filesByParent.get(parent) ?? 0) + 1)
  }
  const files = new Map(fileOccurrences)
  // Siblings share an ancestor chain. Propagate their total in one walk per parent.
  for (const [parent, count] of filesByParent) {
    for (const ancestor of ancestry(parent)) {
      const occurrences = fileOccurrences.get(ancestor)
      // In a malformed cycle, a file on its own ancestor chain was already counted above.
      const own = occurrences !== undefined && native.get(ancestor)?.parentId === parent ? occurrences : 0
      files.set(ancestor, (files.get(ancestor) ?? 0) + count - own)
    }
  }
  for (const fact of [...model.facts, ...model.candidates]) {
    if (!native.has(fact.file)) continue
    for (const id of ancestry(fact.file)) append(facts, id, fact)
  }
  const nodes = new Map(catalog.nodes.map((node) => [node.id, present(node)]))
  const source = (node: AtlasExplorerNode): AtlasSourceReference => ({
    id: node.id,
    label: node.path,
    path: node.kind === "file" ? node.path : undefined,
    revision: manifest.code?.revision ?? undefined,
    manifestId: manifest.manifestId,
    kind: "code",
  })
  const readSources: AtlasSourceReference[] = [
    { id: manifest.manifestId, label: manifest.manifestId, kind: "manifest", manifestId: manifest.manifestId },
    ...(manifest.knowledge?.projection.state === "available"
      ? [
          {
            id: manifest.knowledge.projection.digest ?? manifest.knowledge.projection.path,
            label: manifest.knowledge.projection.path,
            path: manifest.knowledge.projection.path,
            revision: manifest.knowledge.projection.sourceRevision ?? undefined,
            manifestId: manifest.manifestId,
            kind: "knowledge" as const,
          },
        ]
      : []),
  ]

  function ancestry(id: string): string[] {
    const out: string[] = []
    const seen = new Set<string>()
    for (
      let current = native.get(id);
      current && !seen.has(current.id);
      current = current.parentId === null ? undefined : native.get(current.parentId)
    ) {
      seen.add(current.id)
      out.push(current.id)
    }
    return out
  }

  function present(node: CatalogNode): AtlasExplorerNode {
    const attached = facts.get(node.id) ?? []
    const definition = attached.find(
      (fact) => fact.slot === "definition" && !fact.retired && (fact.file === node.path || fact.scope === node.path),
    )
    return {
      id: node.id,
      path: node.path,
      title: node.kind === "repo" ? model.R.project : node.label,
      kind: node.kind,
      fileCount: files.get(node.id) ?? 0,
      factCount: knowledgeAvailable || attached.length ? attached.length : undefined,
      childCount: children.get(node.id)?.length ?? 0,
      indexed: node.indexed,
      ...(definition ? { purpose: { text: definition.claim, source: factSource(definition) } } : {}),
    }
  }

  function factSource(fact: AtlasFact): AtlasSourceReference {
    return {
      id: fact.key,
      label: fact.file,
      path: fact.file,
      revision: fact.derivedAt,
      manifestId: manifest.manifestId,
      kind: "knowledge",
    }
  }

  function ownership(id: string) {
    const node = native.get(id)
    const territory = node?.territoryIndex == null ? undefined : model.R.territories[node.territoryIndex]
    const artifact = manifest.ownership?.artifacts.find(
      (entry) => entry.path.endsWith("TERRITORY-CATALOG.json") && entry.state === "available",
    )
    const declaration: AtlasSourceReference | undefined = artifact
      ? {
          id: artifact.digest ?? artifact.path,
          label: artifact.path,
          path: artifact.path,
          kind: "ownership",
          manifestId: manifest.manifestId,
        }
      : undefined
    const policyActors = model.packOwner(id === "." ? "" : id)
    return {
      territory: territory ? { ...territory, source: declaration } : undefined,
      owners: territory ? [{ id: territory.owner, name: territory.owner, source: declaration }] : [],
      policy: policyActors.length
        ? {
            label: policyActors.join(", "),
            source: manifest.policy
              ? {
                  id: manifest.policy.digest,
                  label: manifest.policy.artifact.path,
                  path: manifest.policy.artifact.path,
                  kind: "policy" as const,
                  manifestId: manifest.manifestId,
                }
              : undefined,
          }
        : undefined,
    }
  }

  function detail(id: string): AtlasObjectDetail | undefined {
    const node = nodes.get(id)
    if (!node) return
    const owned = ownership(id)
    return {
      node,
      facts: knowledgeAvailable || facts.has(id) ? (facts.get(id) ?? []) : undefined,
      ...owned,
      sources: [
        source(node),
        ...owned.owners.flatMap((owner) => (owner.source ? [owner.source] : [])),
        ...(owned.policy?.source ? [owned.policy.source] : []),
      ],
      canDrill: node.kind !== "file",
      ownershipAvailable: true,
    }
  }

  function read(count: number, traversal?: { count: number; depth: number }): AtlasReadView {
    const coverage = catalog.coverage
    const extraction = coverage.extraction
    const classification = coverage.classification
    const details: AtlasCoverageView["details"] = [
      {
        dimension: "universe",
        classification: coverage.universe.enumerated ? "complete" : "unknown",
        detail: t("orchestra.atlas.workspace.universe", { files: extraction.trackedFiles }),
      },
      {
        dimension: "extraction",
        classification,
        detail: t("orchestra.atlas.workspace.extraction", {
          indexed: extraction.indexedFiles,
          unindexed: extraction.unindexedFiles,
          unresolved: extraction.unresolvedReferences + extraction.dynamicReferences + extraction.unmappedReferences,
        }),
      },
      {
        dimension: "traversal",
        classification: "complete",
        detail: traversal
          ? t("orchestra.atlas.workspace.traversal", traversal)
          : t("orchestra.atlas.workspace.noTraversal"),
      },
      {
        dimension: "presentation",
        classification: "complete",
        detail: t("orchestra.atlas.workspace.presentation", { count }),
      },
    ]
    return {
      manifestId: manifest.manifestId,
      revision: manifest.code?.revision ?? undefined,
      consistency: manifest.consistency.state,
      coverage: { classification, details },
      sources: readSources,
    }
  }

  function within(path: string, scope: string) {
    return scope === "." || path === scope || path.startsWith(`${scope}/`)
  }

  // Project an external file to a visible native ancestor, retaining the path identity.
  function external(id: string, scope: string) {
    const chain = ancestry(id)
      .reverse()
      .filter((value) => value !== ".")
    const divergent = chain.find((path) => !within(scope, path)) ?? id
    const key = ["packages", "apps", "modules"].includes(divergent) ? (chain[1] ?? divergent) : divergent
    const node = nodes.get(key)
    return node ? { ...node, external: true } : undefined
  }

  function spatial(id: string) {
    const scope = nodes.get(id)
    if (!scope) return
    const inside = (children.get(id) ?? [])
      .flatMap((key) => {
        const node = nodes.get(key)
        return node ? [node] : []
      })
      .sort(sortNodes)
    const consumerMap = new Map<string, AtlasExplorerNode>()
    const dependencyMap = new Map<string, AtlasExplorerNode>()
    if (id !== ".") {
      const prefix = `${id}/`
      for (const edge of dependencies) {
        const fromInside = edge.from === id || edge.from.startsWith(prefix)
        const toInside = edge.to === id || edge.to.startsWith(prefix)
        if (fromInside === toInside) continue
        const node = external(fromInside ? edge.to : edge.from, id)
        if (node) (fromInside ? dependencyMap : consumerMap).set(node.id, node)
      }
    }
    const consumers = [...consumerMap.values()].sort(sortNodes)
    const used = [...dependencyMap.values()].sort(sortNodes)
    return {
      scope,
      inside,
      consumers,
      dependencies: used,
      breadcrumbs: ancestry(id)
        .reverse()
        .flatMap((key) => nodes.get(key) ?? []),
      edges: [
        ...consumers.map((node) => ({ from: node.id, to: id, relation: "depends-on" as const })),
        ...used.map((node) => ({ from: id, to: node.id, relation: "depends-on" as const })),
        ...inside.map((node) => ({ from: id, to: node.id, relation: "contains" as const })),
      ],
      read: read(inside.length + consumers.length + used.length),
    }
  }

  function consumers(id: string, maxDepth: number | null = null) {
    if (reverse === undefined) {
      reverse = new Map()
      for (const edge of dependencies) append(reverse, edge.to, edge.from)
    }
    const origins = catalog.nodes.filter((node) => node.kind === "file" && within(node.id, id)).map((node) => node.id)
    const seen = new Set(origins)
    const queue = origins.map((origin) => ({ id: origin, path: [origin], depth: 0 }))
    const inclusions: { node: AtlasExplorerNode; path: string[]; manifestId: string; depth: number }[] = []
    let depth = 0
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor]
      if (maxDepth !== null && current.depth >= maxDepth) continue
      for (const next of reverse.get(current.id) ?? []) {
        if (seen.has(next)) continue
        seen.add(next)
        const path = [next, ...current.path]
        const distance = current.depth + 1
        queue.push({ id: next, path, depth: distance })
        depth = Math.max(depth, distance)
        const node = nodes.get(next)
        if (node && !within(next, id)) inclusions.push({ node, path, manifestId: manifest.manifestId, depth: distance })
      }
    }
    return { inclusions, read: read(inclusions.length, { count: inclusions.length, depth }) }
  }

  return {
    catalog,
    manifest,
    nodes,
    facts,
    knowledgeAvailable,
    source,
    factSource,
    detail,
    ownership,
    spatial,
    consumers,
    read,
  }
}

export function nativeOwnershipDocument(
  result: AtlasOutput<"own"> | undefined,
  model: AtlasModel,
): AtlasOwnershipDocumentProps["document"] {
  if (!result || result.state !== "ok" || result.readRefusal || !record(result.pack)) return
  const pack = result.pack
  if (typeof pack.unit !== "string" || !Array.isArray(pack.invariants) || !Array.isArray(pack.advisory)) return
  const governing = pack.invariants.flatMap((item) => {
    if (
      !record(item) ||
      typeof item.nodeId !== "string" ||
      typeof item.claim !== "string" ||
      typeof item.tier !== "string"
    )
      return []
    const fact = model.byKey[item.nodeId]
    return [
      {
        id: item.nodeId,
        claim: item.claim,
        tier: item.tier,
        ...(fact?.claim === item.claim
          ? {
              factKey: fact.key,
              source: {
                id: fact.key,
                label: fact.file,
                path: fact.file,
                revision: fact.derivedAt,
                kind: "knowledge" as const,
              },
            }
          : {}),
      },
    ]
  })
  const advisory = pack.advisory.flatMap((item) => {
    if (!record(item) || typeof item.nodeId !== "string" || typeof item.claim !== "string") return []
    const fact = model.byKey[item.nodeId]
    return fact?.claim === item.claim ? [fact] : []
  })
  const unlinkedAdvisory = pack.advisory.flatMap((item) => {
    if (!record(item) || typeof item.nodeId !== "string" || typeof item.claim !== "string") return []
    if (model.byKey[item.nodeId]?.claim === item.claim) return []
    return [{ id: item.nodeId, claim: item.claim, tier: typeof item.tier === "string" ? item.tier : "" }]
  })
  return {
    mode: "current",
    summary: pack.unit,
    rules: governing,
    advisory,
    unlinkedAdvisory,
    source: { id: `own:${result.scope}`, label: result.tool, kind: "ownership" },
  }
}

function append<T>(map: Map<string, T[]>, key: string, value: T) {
  const values = map.get(key)
  if (values) values.push(value)
  else map.set(key, [value])
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function sortNodes(a: AtlasExplorerNode, b: AtlasExplorerNode) {
  return (
    Number(a.kind === "file") - Number(b.kind === "file") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
  )
}
