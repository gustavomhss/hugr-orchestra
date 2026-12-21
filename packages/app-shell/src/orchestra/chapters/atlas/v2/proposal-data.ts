import type { AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import type { useLanguage } from "@/context/language"
import type { createWorkspaceModel } from "./model"

const PLAN = "docs/specs/atlas-2/PLAN.md"
const PARTS = [
  { id: "read-identity", name: "identity", path: "modules/atlas/packages/adapter-io/src/surface/read-source.ts" },
  { id: "query-provenance", name: "query", path: "packages/core/src/atlas-query.ts" },
  { id: "explicit-delivery", name: "delivery", path: "packages/core/src/atlas-host.ts" },
] as const

export function atlasProposal(
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>,
  t: ReturnType<typeof useLanguage>["t"],
): AtlasProposalDocument | undefined {
  if (!workspace.nodes.has(PLAN)) return
  const origin = {
    id: "atlas-2-contract-r1",
    label: "Atlas 2.0 · AT2-R1",
    path: PLAN,
    revision: "5feb6851cada9e1a763cb6cb4c71c99bd8339391",
  }
  const sources = PARTS.flatMap((part) => {
    const node = workspace.nodes.get(part.path)
    return node ? [workspace.source(node)] : []
  })
  return {
    schemaVersion: 1,
    title: t("orchestra.atlas.narrative.proposal.starterTitle"),
    version: "AT2-R1",
    owner: t("orchestra.atlas.narrative.proposal.starterOwner"),
    origin,
    assumptions: [
      t("orchestra.atlas.narrative.proposal.assumption1"),
      t("orchestra.atlas.narrative.proposal.assumption2"),
    ],
    elements: PARTS.map((part) => ({
      id: part.id,
      title: t(`orchestra.atlas.narrative.proposal.${part.name}.title`),
      intent: t(`orchestra.atlas.narrative.proposal.${part.name}.intent`),
      criteria: [
        { id: `${part.id}:1`, text: t(`orchestra.atlas.narrative.proposal.${part.name}.criterion1`) },
        { id: `${part.id}:2`, text: t(`orchestra.atlas.narrative.proposal.${part.name}.criterion2`) },
      ],
    })),
    relations: [
      { from: "read-identity", to: "query-provenance", label: t("orchestra.atlas.narrative.proposal.feeds") },
      { from: "query-provenance", to: "explicit-delivery", label: t("orchestra.atlas.narrative.proposal.informs") },
    ],
    mappings: PARTS.flatMap((part) => {
      const source = sources.find((entry) => entry.path === part.path)
      return source
        ? [
            {
              elementId: part.id,
              objectId: part.path,
              sourceRef: source.id,
              manifestId: workspace.manifest.manifestId,
              state: "suggested" as const,
              criteria: [],
              evidence: "",
            },
          ]
        : []
    }),
    sources: [origin, ...sources],
    manifests: [workspace.manifest],
  }
}

export function proposalStatus(document: AtlasProposalDocument, elementId: string) {
  const element = document.elements.find((item) => item.id === elementId)
  const mappings = document.mappings.filter((mapping) => mapping.elementId === elementId)
  const accepted = mappings.filter(
    (mapping) => mapping.state === "accepted" && mapping.actor && mapping.acceptedAt && mapping.evidence.trim(),
  )
  // Separate readings cannot jointly establish one implementation state. This
  // status records reviewers' declarations; it never implies native verification.
  const readings = [...new Set(accepted.map((mapping) => mapping.manifestId))]
  if (
    element?.criteria.length &&
    readings.some((manifestId) => {
      const criteria = new Set(
        accepted.filter((mapping) => mapping.manifestId === manifestId).flatMap((mapping) => mapping.criteria),
      )
      return element.criteria.every((criterion) => criteria.has(criterion.id))
    })
  )
    return "evidenced" as const
  return accepted.length ? ("accepted" as const) : mappings.length ? ("suggested" as const) : ("proposed" as const)
}
