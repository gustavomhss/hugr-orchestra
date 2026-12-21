import { Schema } from "effect"
import { AtlasReadManifest } from "./atlas-read"
import { AtlasWorkspaceSource } from "./atlas-workspace"
import { optional } from "./schema"

const ID = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))
const Text = Schema.String.check(Schema.isMaxLength(32768))
export const AtlasFlowStep = Schema.Struct({
  id: ID,
  objectId: ID,
  title: ID,
  explanation: Text,
  sourceRefs: Schema.Array(ID),
  next: Schema.Array(ID),
  action: optional(Schema.Literals(["facts", "review", "ownership", "memory", "activity", "queries", "explore"])),
})
export const AtlasFlowDocument = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  title: ID,
  classification: Schema.Literals(["explanatory", "code-flow", "recorded-execution"]),
  origin: Schema.Struct({ producer: ID, version: ID, investigationId: optional(ID) }),
  manifest: AtlasReadManifest,
  sources: Schema.Array(AtlasWorkspaceSource),
  steps: Schema.Array(AtlasFlowStep),
  evidenceRefs: Schema.Array(ID),
}).annotate({ identifier: "Atlas.FlowDocument" })
export type AtlasFlowDocument = typeof AtlasFlowDocument.Type

export const AtlasProposalElement = Schema.Struct({
  id: ID,
  title: ID,
  intent: Text,
  criteria: Schema.Array(Schema.Struct({ id: ID, text: ID })),
})
export const AtlasProposalMapping = Schema.Struct({
  elementId: ID,
  objectId: ID,
  sourceRef: ID,
  manifestId: ID,
  state: Schema.Literals(["suggested", "accepted"]),
  actor: optional(ID),
  acceptedAt: optional(ID),
  criteria: Schema.Array(ID),
  evidence: Text,
})
export const AtlasProposalDocument = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  title: ID,
  version: ID,
  owner: ID,
  origin: AtlasWorkspaceSource,
  assumptions: Schema.Array(Text),
  elements: Schema.Array(AtlasProposalElement),
  relations: Schema.Array(Schema.Struct({ from: ID, to: ID, label: ID })),
  mappings: Schema.Array(AtlasProposalMapping),
  sources: Schema.Array(AtlasWorkspaceSource),
  manifests: Schema.Array(AtlasReadManifest),
}).annotate({ identifier: "Atlas.ProposalDocument" })
export type AtlasProposalDocument = typeof AtlasProposalDocument.Type

/** Structural validation preserves declarations; it does not turn saved claims into native proof. */
export function narrativeIssues(document: AtlasFlowDocument | AtlasProposalDocument): readonly string[] {
  const sources = new Map(document.sources.map((source) => [source.id, source]))
  if (sources.size !== document.sources.length || document.sources.some((source) => !source.id.trim()))
    return ["narrative-source-identity-invalid"]
  if ("steps" in document) {
    const ids = new Set(document.steps.map((step) => step.id))
    if (!ids.size || ids.size !== document.steps.length || ids.size > 250) return ["flow-step-identity-invalid"]
    if (
      document.steps.some(
        (step) =>
          !step.sourceRefs.length ||
          new Set(step.sourceRefs).size !== step.sourceRefs.length ||
          new Set(step.next).size !== step.next.length ||
          step.sourceRefs.some((id) => !sources.has(id)) ||
          step.next.some((id) => !ids.has(id)) ||
          !step.sourceRefs.some((id) => {
            const source = sources.get(id)!
            return (
              (source.path ? source.path === step.objectId : source.id === step.objectId) &&
              (!source.manifestId || source.manifestId === document.manifest.manifestId)
            )
          }),
      )
    )
      return ["flow-reference-invalid"]
    if (document.classification !== "explanatory" && !document.evidenceRefs.length) return ["flow-evidence-required"]
    if (document.evidenceRefs.some((id) => !sources.has(id))) return ["flow-evidence-reference-invalid"]
    if (
      document.classification === "recorded-execution" &&
      !document.evidenceRefs.some((id) => ["receipt", "host-receipt", "trace"].includes(sources.get(id)?.kind ?? ""))
    )
      return ["flow-execution-source-required"]
    return []
  }
  const elements = new Map(document.elements.map((element) => [element.id, element]))
  const manifests = new Map(document.manifests.map((manifest) => [manifest.manifestId, manifest]))
  if (
    manifests.size !== document.manifests.length ||
    document.manifests.some((manifest) => !manifest.manifestId.trim())
  )
    return ["proposal-manifest-identity-invalid"]
  const origin = sources.get(document.origin.id)
  if (
    !origin ||
    origin.path !== document.origin.path ||
    origin.revision !== document.origin.revision ||
    origin.manifestId !== document.origin.manifestId ||
    origin.kind !== document.origin.kind
  )
    return ["proposal-origin-reference-invalid"]
  if (!elements.size || elements.size !== document.elements.length || elements.size > 250)
    return ["proposal-element-identity-invalid"]
  if (
    document.elements.some(
      (element) => new Set(element.criteria.map((criterion) => criterion.id)).size !== element.criteria.length,
    )
  )
    return ["proposal-criterion-identity-invalid"]
  if (document.relations.some((relation) => !elements.has(relation.from) || !elements.has(relation.to)))
    return ["proposal-relation-invalid"]
  for (const mapping of document.mappings) {
    const element = elements.get(mapping.elementId)
    const source = sources.get(mapping.sourceRef)
    const manifest = manifests.get(mapping.manifestId)
    if (
      !element ||
      !source ||
      !manifest ||
      source.kind !== "code" ||
      (source.path ? source.path !== mapping.objectId : source.id !== mapping.objectId) ||
      source.manifestId !== mapping.manifestId ||
      source.revision !== (manifest.code?.revision ?? undefined) ||
      new Set(mapping.criteria).size !== mapping.criteria.length ||
      mapping.criteria.some((id) => !element.criteria.some((criterion) => criterion.id === id))
    )
      return ["proposal-mapping-reference-invalid"]
    if (
      mapping.state === "accepted" &&
      (!mapping.actor?.trim() ||
        !mapping.acceptedAt ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(mapping.acceptedAt) ||
        !Number.isFinite(Date.parse(mapping.acceptedAt)) ||
        !mapping.criteria.length ||
        !mapping.evidence.trim())
    )
      return ["proposal-acceptance-incomplete"]
  }
  if (
    new Set(
      document.mappings.map((mapping) => JSON.stringify([mapping.elementId, mapping.objectId, mapping.manifestId])),
    ).size !== document.mappings.length
  )
    return ["proposal-mapping-identity-invalid"]
  return []
}
