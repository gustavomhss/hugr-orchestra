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
// V2 measures the actual camera renderer. V1 lane/scroll receipts remain historical.
export type LayoutCamera = {
  x: number
  y: number
  k: number
  clip: LayoutRect
  scrollLeft: number
  scrollTop: number
  visibleOccurrences: string[]
  partiallyVisibleOccurrences: string[]
}
export type LayoutScene = {
  nodes: LayoutCard[]
  extent: { width: number; height: number }
  connectors: { id: string; path: string }[]
  camera: LayoutCamera
  captureEnvelopeMs: number
}
export type LayoutInput = {
  schemaVersion: 2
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
  geometryBasis: "full-world-layout"
  extent: { width: number; height: number; area: number }
  overlapPairs: { a: string; b: string; area: number }[]
  outsideExtent: string[]
}
export type LayoutResult = {
  nodes: LayoutCard[]
  extent: { width: number; height: number }
  connectors: { id: string; path: string }[]
  geometryDigest: string
  metrics: LayoutMetrics
}
export type LayoutReceipt = {
  schemaVersion: 2
  kind: "atlas-camera-layout-experiment"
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
    comparedRelationIds: string[]
    excludedRelations: { id: string; reason: "containment" | "endpoint-not-in-map" }[]
    duplicateOccurrences: { id: string; lane: LayoutLane }[]
    containment: "Scope membership is metadata; neither alternative fabricates a scope boundary"
  }
  current: {
    samples: (LayoutResult & { captureEnvelopeMs: number; camera: LayoutCamera })[]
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
