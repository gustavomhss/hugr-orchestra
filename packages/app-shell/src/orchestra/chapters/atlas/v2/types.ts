import type { AtlasFact, AtlasUnit } from "../atlas-model"
import type { AtlasQueryOperation } from "@orchestra/schema/atlas-query"
import type { AtlasObjectLocation } from "./reading-location"

// Presentation contracts only. Adapters preserve native identities and calculate reads;
// these components never infer publication, authority or completeness from appearance.
export type AtlasSourceReference = {
  id: string
  label: string
  path?: string
  revision?: string
  manifestId?: string
  kind?: "code" | "knowledge" | "ownership" | "policy" | "manifest"
}

export type AtlasCoverageView = {
  classification: "complete" | "partial" | "unknown"
  summary?: string
  details: readonly {
    dimension: "universe" | "extraction" | "traversal" | "presentation"
    classification: "complete" | "partial" | "unknown"
    detail: string
  }[]
}

export type AtlasReadView = {
  manifestId?: string
  revision?: string
  consistency: "coherent" | "mixed" | "unknown"
  coverage: AtlasCoverageView
  sources: readonly AtlasSourceReference[]
}

export type AtlasExplorerNode = {
  id: string
  path: string
  title: string
  kind: "repo" | "unit" | "directory" | "file"
  group?: AtlasUnit["group"]
  purpose?: { text: string; source: AtlasSourceReference }
  fileCount?: number
  factCount?: number
  childCount?: number
  indexed?: boolean
  external?: boolean
}

export type AtlasOwnerDeclaration = {
  id: string
  name: string
  source?: AtlasSourceReference
}

export type AtlasObjectDetail = {
  node: AtlasExplorerNode
  // Undefined means that knowledge was not available, not a measured empty set.
  facts?: readonly AtlasFact[]
  owners: readonly AtlasOwnerDeclaration[]
  policy?: { label: string; source?: AtlasSourceReference }
  sources: readonly AtlasSourceReference[]
  canDrill: boolean
  ownershipAvailable: boolean
}

export type AtlasExplorerProps = {
  scope: AtlasExplorerNode
  breadcrumbs: readonly AtlasExplorerNode[]
  consumers: readonly AtlasExplorerNode[]
  inside: readonly AtlasExplorerNode[]
  dependencies: readonly AtlasExplorerNode[]
  edges: readonly { from: string; to: string; relation: "contains" | "depends-on" }[]
  selection?: AtlasObjectDetail
  read: AtlasReadView
  loading?: boolean
  error?: string
  preparationTarget?: AtlasExplorerNode
  impactOrigin?: AtlasExplorerNode
  filter?: string
  presentation?: "map" | "list"
  onChangeFilter?: (filter: string) => void
  onChangePresentation?: (presentation: "map" | "list") => void
  onSelect: (id: string) => void
  onDrill: (id: string) => void
  onClearSelection: () => void
  onBack?: () => void
  onRetry?: () => void
  onOpenFact: (key: string) => void
  onOpenOwnership: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onPrepare?: (id: string) => void
  onSetPreparationTarget?: (id: string) => void
  onInvestigateImpact?: (id: string) => void
  onAsk?: (id: string) => void
}

export type AtlasDocumentRule = {
  id: string
  claim: string
  tier: string
  factKey?: string
  source?: AtlasSourceReference
}

export type AtlasOwnershipDocumentProps = {
  scope: AtlasExplorerNode
  owners: readonly AtlasOwnerDeclaration[]
  policy?: { label: string; source?: AtlasSourceReference }
  document?: {
    mode: "snapshot" | "current"
    summary?: string
    rules: readonly AtlasDocumentRule[]
    gotchas?: readonly AtlasDocumentRule[]
    advisory: readonly AtlasFact[]
    unlinkedAdvisory?: readonly AtlasDocumentRule[]
    source?: AtlasSourceReference
  }
  // A readable snapshot alone does not prove either publication or delivery.
  publication: { state: "verified" | "unknown" | "unavailable"; source?: AtlasSourceReference }
  delivery: { state: "verified" | "unknown" | "unavailable"; source?: AtlasSourceReference }
  consumers: readonly AtlasExplorerNode[]
  dependencies: readonly AtlasExplorerNode[]
  read: AtlasReadView
  onBack: () => void
  onOpenFact: (key: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onSelect: (id: string) => void
}

export type AtlasReadMode = "facts" | "briefing" | "dependents" | "verify"

export type AtlasReadAnswerProps = {
  scopes: readonly AtlasExplorerNode[]
  query: { mode: AtlasReadMode; scopeId: string; text: string }
  availableModes: readonly AtlasReadMode[]
  status: "idle" | "loading" | "ready" | "unavailable" | "error"
  error?: string
  verification?: AtlasQueryOperation["verification"]
  maxDepth?: number | null
  onChangeVerification?: (value: NonNullable<AtlasQueryOperation["verification"]>) => void
  onChangeDepth?: (value: number | null) => void
  onCancel?: () => void
  result?: {
    // Result scope remains tied to the completed read, independently of the composer.
    scope: AtlasExplorerNode
    mode: AtlasReadMode
    question?: string
    inputText?: string
    summary?: string
    facts: readonly AtlasFact[]
    objects: readonly AtlasExplorerNode[]
    paths?: readonly { objectId: string; path: readonly string[] }[]
    verdict?: { state: "supported" | "refuted" | "abstained"; reason: string }
    read: AtlasReadView
  }
  onChangeQuery: (patch: Partial<AtlasReadAnswerProps["query"]>) => void
  onRun: () => void
  onOpenFact: (key: string) => void
  onSelect: (id: string) => void
  // Without an explicit compatibility decision a historical object is read-only.
  objectLocation?: (id: string) => AtlasObjectLocation
  onOpenSource: (source: AtlasSourceReference) => void
  onPrepare?: (id: string) => void
  preparationTarget?: AtlasExplorerNode
}
