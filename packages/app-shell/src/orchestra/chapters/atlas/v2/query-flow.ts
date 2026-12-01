import { narrativeIssues, type AtlasFlowDocument } from "@orchestra/schema/atlas-narrative"
import type { useLanguage } from "@/context/language"
import { captureInvestigation, savedQuery, investigationPayload, type AtlasInvestigation } from "./query-data"

const DETAIL_STEPS = 23
type Translate = ReturnType<typeof useLanguage>["t"]

export function queryFlowOutline(investigation: AtlasInvestigation) {
  const total = investigation.result.facts.length + investigation.result.objects.length
  return {
    steps: 1 + Math.min(DETAIL_STEPS, total),
    included: Math.min(DETAIL_STEPS, total),
    omitted: Math.max(0, total - DETAIL_STEPS),
    total,
  }
}

export function queryFlow(
  investigation: AtlasInvestigation,
  investigationId: string,
  title: string,
  t: Translate,
): AtlasFlowDocument {
  const captured = captureInvestigation(
    investigation.result,
    investigation.question,
    investigation.previous,
    investigation.schemaVersion,
  )
  if (!investigationId.trim() || !savedQuery(investigationPayload(captured)))
    throw new Error("A valid preserved investigation is required for a flow")
  const result = captured.result
  const outline = queryFlowOutline(captured)
  const sources: AtlasFlowDocument["sources"][number][] = [
    {
      id: result.scope.id,
      label: result.scope.label,
      path: result.scope.kind === "file" ? result.scope.path : undefined,
      kind: "code",
      manifestId: result.manifest.manifestId,
      revision: result.manifest.code?.revision ?? undefined,
    },
    {
      id: result.manifest.manifestId,
      label: result.manifest.manifestId,
      kind: "manifest",
      manifestId: result.manifest.manifestId,
    },
    {
      id: `investigation:${investigationId}`,
      label: captured.question || result.scope.label,
      kind: "investigation",
      manifestId: result.manifest.manifestId,
    },
  ]
  const overview = [
    captured.question || t("orchestra.atlas.query.artifact.flowQuestion", { scope: result.scope.label }),
    t("orchestra.atlas.query.artifact.flowSummary", { facts: result.facts.length, objects: result.objects.length }),
    t(`orchestra.atlas.query.artifact.coverage.${result.coverage.classification}`),
    t("orchestra.atlas.query.artifact.flowLimits", {
      omitted: result.coverage.presentation.omitted,
      depth: result.operation.maxDepth ?? t("orchestra.atlas.query.artifact.unlimitedDepth"),
    }),
    ...(result.verdict
      ? [
          t("orchestra.atlas.query.artifact.flowVerdict", {
            state: t(`orchestra.atlas.query.artifact.verdict.${result.verdict.state}`),
            reason: result.verdict.reason,
          }),
        ]
      : []),
    ...(outline.omitted
      ? [t("orchestra.atlas.query.artifact.flowOmitted", { included: outline.included, total: outline.total })]
      : []),
  ].join("\n\n")
  const steps: AtlasFlowDocument["steps"][number][] = [
    {
      id: "investigation-overview",
      objectId: result.scope.id,
      title: t("orchestra.atlas.query.artifact.flowOverview"),
      explanation: overview,
      sourceRefs: sources.map((source) => source.id),
      next: [],
      action: "queries",
    },
  ]
  for (const fact of result.facts.slice(0, DETAIL_STEPS)) {
    sources.push({
      id: fact.key,
      label: fact.file,
      path: fact.file,
      revision: fact.derivedAt,
      manifestId: result.manifest.manifestId,
      kind: "knowledge",
    })
    steps.push({
      id: `investigation-step-${steps.length}`,
      objectId: fact.file,
      title: t(
        result.candidateKeys.includes(fact.key)
          ? "orchestra.atlas.query.artifact.flowCandidate"
          : "orchestra.atlas.query.artifact.flowFact",
        { index: steps.length },
      ),
      explanation: `${fact.claim}\n\n${t("orchestra.atlas.query.artifact.flowClaimNote", { file: fact.file })}`,
      sourceRefs: [fact.key, result.manifest.manifestId],
      next: [],
      action: "facts",
    })
  }
  for (const node of result.objects.slice(0, Math.max(0, DETAIL_STEPS - result.facts.length))) {
    if (!sources.some((source) => source.id === node.id))
      sources.push({
        id: node.id,
        label: node.label,
        path: node.kind === "file" ? node.path : undefined,
        revision: result.manifest.code?.revision ?? undefined,
        manifestId: result.manifest.manifestId,
        kind: "code",
      })
    const witnesses = result.inclusions.filter((entry) => entry.objectId === node.id)
    steps.push({
      id: `investigation-step-${steps.length}`,
      objectId: node.id,
      title: node.label,
      explanation: [
        t("orchestra.atlas.query.artifact.flowObject", { object: node.id }),
        ...witnesses.map((witness) =>
          t("orchestra.atlas.query.artifact.flowWitness", { path: witness.path.join(" → "), depth: witness.depth }),
        ),
      ].join("\n\n"),
      sourceRefs: [node.id, result.manifest.manifestId, `investigation:${investigationId}`],
      next: [],
      action: "explore",
    })
  }
  const document: AtlasFlowDocument = {
    schemaVersion: 1,
    title,
    classification: "explanatory",
    origin: { producer: "atlas-investigation-flow", version: "1", investigationId },
    manifest: result.manifest,
    sources,
    evidenceRefs: [],
    steps: steps.map((step, index) => ({ ...step, next: index + 1 < steps.length ? [steps[index + 1].id] : [] })),
  }
  if (narrativeIssues(document).length) throw new Error("The investigation flow has inconsistent references")
  return document
}
