import type { AtlasSnapshot } from "@orchestra/atlas-boundary/surface"

export type LayoutRect = { x: number; y: number; width: number; height: number }
export type LayoutLane = "consumers" | "inside" | "dependencies"
export type LayoutCard = LayoutRect & {
  id: string
  occurrence: string
  label: string
  lane: LayoutLane
  selected: boolean
}
export type LayoutEdge = { id: string; from: string; to: string; relation: "contains" | "depends-on" }
export type LayoutAnchor = { id: string; occurrence: string; rect: LayoutRect; clip: LayoutRect }
export type LayoutVisibility = {
  visibleAnchorOccurrences: string[]
  connectorRelationIds: string[]
  clippedRelationIds: string[]
}
export type LayoutUnitViewport = {
  selector: string
  clip: LayoutRect
  scrollTop: number
  scrollLeft: number
  scrollWidth: number
  scrollHeight: number
  clientWidth: number
  clientHeight: number
  overflowX: string
  overflowY: string
  visibleOccurrences: string[]
  partiallyVisibleOccurrences: string[]
}
export type LayoutScene = {
  nodes: LayoutCard[]
  group: LayoutRect
  scopeAnchor: LayoutRect
  extent: { width: number; height: number }
  connectorPaths: string[]
  connectorRelationIds: string[]
  anchors: LayoutAnchor[]
  unitViewport: LayoutUnitViewport
  captureEnvelopeMs: number
}
export type LayoutInput = {
  schemaVersion: 1
  scope: string
  selectedId: string
  sourceURL: string
  snapshot: AtlasSnapshot
  viewport: { width: number; height: number }
  theme: "light"
  scenes: LayoutScene[]
}
export type LayoutMetrics = {
  nodeCount: number
  uniqueObjectCount: number
  visibleNodeCount: number
  geometryBasis: "unit-viewport-clipped" | "full-layout"
  extent: { width: number; height: number; area: number }
  overlapPairs: { a: string; b: string; area: number }[]
  outsideScope: string[]
}
export type LayoutResult = {
  nodes: LayoutCard[]
  group: LayoutRect
  extent: { width: number; height: number }
  edgePaths: string[]
  unitViewport: LayoutUnitViewport | null
  geometryDigest: string
  metrics: LayoutMetrics
}
export type LayoutReceipt = {
  schemaVersion: 1
  kind: "atlas-layout-engine-experiment"
  inputSHA256: string
  binding: {
    scope: string
    selectedId: string
    manifestId: string
    sourceRevision: string | null
    viewport: { width: number; height: number }
    theme: "light"
  }
  runtime: { engine: "bun"; version: string; nodeCompatibilityVersion: string; platform: string; arch: string }
  tool: {
    package: "elkjs"
    version: "0.12.0"
    installPort: "Npm.add"
    installEnvelopeMs: number
    entrypoint: string
    loadedModules: { path: string; sha256: string }[]
    workerMode: "package-default-without-workerUrl"
    release: string
    documentation: string[]
  }
  projection: {
    producer: "createWorkspaceModel(createAtlasModel(snapshot)).spatial(scope)"
    sourceFiles: { path: string; sha256: string }[]
    modelEnvelopeMs: number
    scope: { id: string; title: string }
    nodes: { id: string; lane: LayoutLane }[]
    edges: LayoutEdge[]
    omission: { current: string[]; elk: string[] }
    containment: "Both alternatives represent contains edges by nesting cards inside the scope boundary"
  }
  current: {
    samples: (LayoutResult & { captureEnvelopeMs: number; visibility: LayoutVisibility })[]
    identicalGeometry: boolean
  }
  elk: {
    runtime: { engine: "node"; version: string; executable: string; platform: string; arch: string }
    processEnvelopeMs: number
    inputSHA256: string
    options: Record<string, string>
    samples: (LayoutResult & { layoutMs: number })[]
    identicalGeometry: boolean
  }
  decision: { status: "PENDING_REVIEW"; engine: null }
  limits: string[]
}
