import type { AtlasExplorerNode, AtlasExplorerProps, AtlasObjectDetail } from "./types"

export type ExplorerDetailLevel = "overview" | "standard" | "detail"
export type ExplorerReaderState = { tab: "summary" | "facts" | "sources"; scrollTop: number }
export type ExplorerLane = "consumers" | "inside" | "dependencies"
export type ExplorerViewport = {
  detailLevel: ExplorerDetailLevel
  pages: Record<ExplorerLane, number>
  scroll: Record<ExplorerLane, number>
  camera?: { k: number; x: number; y: number }
  readingCamera?: { k: number; x: number; y: number }
  manualCamera?: boolean
  selection?: string
  canvasScroll?: number
  canvasScrollLeft?: number
  canvasAnchor?: { key: string; left: number; top: number }
  anchors?: Partial<Record<ExplorerLane, { id: string; offset: number }>>
}
export type ExplorerNativeRelation = AtlasExplorerProps["edges"][number] & {
  source: "git-index" | "code-index"
}
export type ExplorerRelation = AtlasExplorerProps["edges"][number] & {
  id: string
  links: readonly ExplorerNativeRelation[]
  nativeAvailable: boolean
}
export type ExplorerIntegration = {
  requestedObjectId?: string
  catalogNodes?: readonly AtlasExplorerNode[]
  catalogEdges?: readonly ExplorerNativeRelation[]
  getDetail?: (id: string) => AtlasObjectDetail | undefined
  relationSelection?: string
  onSelectRelation?: (id: string | undefined) => void
  detailLevel?: ExplorerDetailLevel
  onChangeDetailLevel?: (level: ExplorerDetailLevel) => void
  viewportCache?: Map<string, ExplorerViewport>
  readerStateCache?: Map<string, ExplorerReaderState>
  onSearchRepository?: (query: string) => void
}

export const EXPLORER_PAGE_SIZE = 36
export const EXPLORER_DETAIL_LEVELS: readonly ExplorerDetailLevel[] = ["overview", "standard", "detail"]

export function compareExplorerIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

export function explorerRelationId(edge: AtlasExplorerProps["edges"][number]) {
  // This identifies a displayed relation, never an object or a native index record.
  return JSON.stringify([edge.relation, edge.from, edge.to])
}

export function explorerWithin(id: string, scope: string) {
  return scope === "." || id === scope || id.startsWith(`${scope}/`)
}

export function projectExplorerRelations(
  scope: string,
  visible: readonly AtlasExplorerNode[],
  fallback: AtlasExplorerProps["edges"],
  native?: readonly ExplorerNativeRelation[],
): { relations: ExplorerRelation[]; collapsed: number; omitted: number } {
  if (!native)
    return {
      relations: fallback.map((edge) => ({ ...edge, id: explorerRelationId(edge), links: [], nativeAvailable: false })),
      collapsed: 0,
      omitted: 0,
    }
  const candidates = [...visible].sort((a, b) => b.id.length - a.id.length || compareExplorerIdentity(a.id, b.id))
  const projected = new Map<string, string | undefined>()
  const project = (id: string) => {
    if (id === scope) return scope
    if (projected.has(id)) return projected.get(id)
    const result = candidates.find((node) => explorerWithin(id, node.id))?.id
    // Many native edges share endpoints; misses belong to this projection too.
    projected.set(id, result)
    return result
  }
  const grouped = new Map<string, Omit<ExplorerRelation, "links"> & { links: ExplorerNativeRelation[] }>()
  const unique = new Set<string>()
  let collapsed = 0
  let omitted = 0
  for (const link of native) {
    if (!explorerWithin(link.from, scope) && !explorerWithin(link.to, scope)) continue
    if (link.relation === "contains" && link.from !== scope) continue
    const identity = JSON.stringify([link.relation, link.from, link.to, link.source])
    if (unique.has(identity)) continue
    unique.add(identity)
    const from = project(link.from)
    const to = project(link.to)
    if (!from || !to) {
      omitted++
      continue
    }
    if (from === to) {
      if (link.relation === "depends-on") collapsed++
      continue
    }
    const edge = { from, to, relation: link.relation }
    const id = explorerRelationId(edge)
    const existing = grouped.get(id)
    if (existing) {
      existing.links.push(link)
      continue
    }
    grouped.set(id, { ...edge, id, links: [link], nativeAvailable: true })
  }
  return {
    relations: [...grouped.values()].sort((a, b) => compareExplorerIdentity(a.id, b.id)),
    collapsed,
    omitted,
  }
}

function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
}

export function searchExplorerNodes(nodes: readonly AtlasExplorerNode[], scope: string, query: string) {
  const words = [...new Set(normalize(query).trim().split(/\s+/).filter(Boolean))]
  if (!words.length) return []
  const seen = new Set<string>()
  return nodes
    .flatMap((node) => {
      if (node.id === scope || !explorerWithin(node.id, scope) || seen.has(node.id)) return []
      seen.add(node.id)
      const name = normalize(node.title)
      const path = normalize(node.path)
      const purpose = normalize(node.purpose?.text ?? "")
      if (!words.every((word) => name.includes(word) || path.includes(word) || purpose.includes(word))) return []
      const matched =
        purpose && words.some((word) => purpose.includes(word))
          ? "purpose"
          : words.some((word) => name.includes(word))
            ? "name"
            : "path"
      const score = words.reduce(
        (value, word) =>
          value +
          (name === word ? 12 : name.startsWith(word) ? 8 : name.includes(word) ? 5 : 0) +
          (purpose.includes(word) ? 4 : 0),
        0,
      )
      return [{ node, matched, score }]
    })
    .sort((a, b) => b.score - a.score || compareExplorerIdentity(a.node.title, b.node.title) || compareExplorerIdentity(a.node.id, b.node.id))
}

export function explorerPage<T>(items: readonly T[], requested: number, size = EXPLORER_PAGE_SIZE) {
  const pageSize = Math.max(1, Math.floor(Number.isFinite(size) ? size : EXPLORER_PAGE_SIZE))
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1)
  const page = Math.max(0, Math.min(last, Math.floor(Number.isFinite(requested) ? requested : 0)))
  const start = page * pageSize
  return {
    items: items.slice(start, start + pageSize),
    page,
    last,
    start: items.length ? start + 1 : 0,
    end: Math.min(start + pageSize, items.length),
    total: items.length,
  }
}

export function nextExplorerNode(
  nodes: readonly { id: string; x: number; y: number; width: number; height: number }[],
  currentId: string,
  direction: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
) {
  const current = nodes.find((node) => node.id === currentId)
  if (!current) return
  const horizontal = direction === "ArrowLeft" || direction === "ArrowRight"
  const sign = direction === "ArrowLeft" || direction === "ArrowUp" ? -1 : 1
  const center = { x: current.x + current.width / 2, y: current.y + current.height / 2 }
  return nodes
    .flatMap((node) => {
      if (node.id === currentId) return []
      const dx = node.x + node.width / 2 - center.x
      const dy = node.y + node.height / 2 - center.y
      const forward = (horizontal ? dx : dy) * sign
      if (forward <= 1) return []
      const cross = Math.abs(horizontal ? dy : dx)
      return [{ id: node.id, score: forward + cross * 3 }]
    })
    .sort((a, b) => a.score - b.score || compareExplorerIdentity(a.id, b.id))[0]?.id
}

