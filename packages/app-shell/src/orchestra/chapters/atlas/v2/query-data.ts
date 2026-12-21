import { AtlasQueryResult } from "@orchestra/schema/atlas-query"
import { Option, Schema } from "effect"
import { unwrap } from "solid-js/store"
import type { useLanguage } from "@/context/language"
import type { AtlasFact } from "../atlas-model"
import type { AtlasReadAnswerProps, AtlasReadView } from "./types"

export type CompletedAtlasQuery = Extract<AtlasQueryResult, { state: "ok" }>
type Translate = ReturnType<typeof useLanguage>["t"]

const PreviousExecution = Schema.Struct({
  executionId: Schema.String.check(Schema.isMinLength(1)),
  artifactId: Schema.NullOr(Schema.String.check(Schema.isMinLength(1))),
  manifestId: Schema.String.check(Schema.isMinLength(1)),
  operationDigest: Schema.String.check(Schema.isMinLength(1)),
})
export type AtlasPreviousExecution = typeof PreviousExecution.Type
export type AtlasInvestigation = {
  schemaVersion: 1 | 2
  question: string
  result: CompletedAtlasQuery
  previous: AtlasPreviousExecution | null
}
const LegacySavedQuery = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  question: Schema.String,
  result: AtlasQueryResult,
})
const SavedQuery = Schema.Union([
  LegacySavedQuery,
  Schema.Struct({
    ...LegacySavedQuery.fields,
    schemaVersion: Schema.Literal(2),
    previous: Schema.NullOr(PreviousExecution),
  }),
])

export function savedQuery(value: unknown): AtlasInvestigation | undefined {
  const decoded = Option.getOrUndefined(Schema.decodeUnknownOption(SavedQuery)(value))
  if (!decoded || decoded.result.state !== "ok") return
  const result = decoded.result
  if (
    result.identity.manifestId !== result.manifest.manifestId ||
    result.identity.operation.scope !== result.operation.scope ||
    result.scope.id !== result.operation.scope ||
    result.identity.operation.kind !== `query:${result.operation.mode}` ||
    result.identity.operation.maxDepth !== result.operation.maxDepth
  )
    return
  const facts = new Set(result.facts.map((fact) => fact.key))
  const objects = new Set(result.objects.map((object) => object.id))
  const previous = decoded.schemaVersion === 2 ? decoded.previous : null
  if (
    facts.size !== result.facts.length ||
    objects.size !== result.objects.length ||
    previous?.executionId === result.executionId ||
    result.candidateKeys.some((key) => !facts.has(key)) ||
    result.inclusions.some(
      (inclusion) =>
        inclusion.manifestId !== result.manifest.manifestId ||
        !objects.has(inclusion.objectId) ||
        inclusion.originId !== result.operation.scope ||
        inclusion.path[0] !== inclusion.objectId ||
        inclusion.depth !== inclusion.path.length - 1 ||
        !(
          result.operation.scope === "." ||
          inclusion.path.at(-1) === result.operation.scope ||
          inclusion.path.at(-1)?.startsWith(result.operation.scope + "/")
        ),
    )
  )
    return
  return { schemaVersion: decoded.schemaVersion, question: decoded.question, result: decoded.result, previous }
}

export function captureInvestigation(
  result: CompletedAtlasQuery,
  question: string,
  previous: AtlasPreviousExecution | null = null,
  schemaVersion: 1 | 2 = 2,
): AtlasInvestigation {
  return structuredClone(unwrap({ schemaVersion, question, result, previous }))
}

export function investigationPayload(investigation: AtlasInvestigation) {
  const captured = captureInvestigation(
    investigation.result,
    investigation.question,
    investigation.previous,
    investigation.schemaVersion,
  )
  return captured.schemaVersion === 1
    ? { schemaVersion: 1, question: captured.question, result: captured.result }
    : captured
}

export function queryFacts(result: CompletedAtlasQuery): AtlasFact[] {
  return result.facts.map((fact) => ({
    // Results live in a Solid store; native structuredClone cannot clone its proxies.
    ...structuredClone(unwrap(fact)),
    sameAs: fact.sameAs ? [...fact.sameAs] : null,
    drift: fact.drift
      ? {
          ...fact.drift,
          hunks: fact.drift.hunks.map((hunk) => ({ ...hunk, lines: [...hunk.lines] })),
          commits: fact.drift.commits.map((commit): [string, string] => [commit[0], commit[1]]),
        }
      : undefined,
    kind: result.candidateKeys.includes(fact.key) ? "candidate" : "fact",
    factKind: fact.kind,
    retired: fact.authoring === "SUPERSEDED",
    regrounded: false,
    promotedNow: false,
    discarded: false,
  }))
}

export function queryRead(result: CompletedAtlasQuery, t: Translate): AtlasReadView {
  const coverage = result.coverage
  return {
    manifestId: result.manifest.manifestId,
    revision: result.manifest.code?.revision ?? undefined,
    consistency: result.manifest.consistency.state,
    coverage: {
      classification: coverage.classification,
      details: [
        {
          dimension: "universe",
          classification: coverage.universe.enumerated ? "complete" : "unknown",
          detail: t("orchestra.atlas.workspace.universe", { files: coverage.extraction.trackedFiles }),
        },
        {
          dimension: "extraction",
          classification: coverage.classification,
          detail: t("orchestra.atlas.workspace.extraction", {
            indexed: coverage.extraction.indexedFiles,
            unindexed: coverage.extraction.unindexedFiles,
            unresolved:
              coverage.extraction.unresolvedReferences +
              coverage.extraction.dynamicReferences +
              coverage.extraction.unmappedReferences,
          }),
        },
        {
          dimension: "traversal",
          classification: coverage.traversal.completed ? "complete" : "partial",
          detail: t(
            coverage.traversal.completed ? "orchestra.atlas.query.traversalDone" : "orchestra.atlas.query.depthLimited",
            { count: coverage.traversal.reached, depth: coverage.traversal.maxDepth ?? 0 },
          ),
        },
        {
          dimension: "presentation",
          classification:
            coverage.presentation.omitted || coverage.presentation.paginated || coverage.presentation.aggregated
              ? "partial"
              : "complete",
          detail: t(
            coverage.presentation.omitted || coverage.presentation.paginated || coverage.presentation.aggregated
              ? "orchestra.atlas.query.presentationPartial"
              : "orchestra.atlas.workspace.presentation",
            {
              count: coverage.presentation.returned,
              omitted: coverage.presentation.omitted,
              aggregated: coverage.presentation.aggregated,
            },
          ),
        },
      ],
    },
    sources: [
      {
        id: result.manifest.manifestId,
        label: result.manifest.manifestId,
        kind: "manifest",
        manifestId: result.manifest.manifestId,
      },
      ...result.facts.map((fact) => ({
        id: fact.key,
        label: fact.file,
        path: fact.file,
        revision: fact.derivedAt,
        manifestId: result.manifest.manifestId,
        kind: "knowledge" as const,
      })),
      ...(result.manifest.index?.artifacts
        .filter((artifact) => artifact.state === "available")
        .map((artifact) => ({
          id: artifact.digest ?? artifact.path,
          label: artifact.path,
          path: artifact.path,
          manifestId: result.manifest.manifestId,
          kind: "code" as const,
        })) ?? []),
    ],
  }
}

export function queryPresentation(
  result: CompletedAtlasQuery,
  question: string,
  t: Translate,
): NonNullable<AtlasReadAnswerProps["result"]> {
  return {
    scope: { ...result.scope, title: result.scope.label },
    mode: result.operation.mode,
    question,
    inputText: result.operation.verification?.target ?? result.operation.text,
    summary: t(
      result.operation.mode === "dependents"
        ? "orchestra.atlas.workspace.consumerSummary"
        : result.operation.mode === "briefing"
          ? "orchestra.atlas.query.briefingRecordNote"
          : result.operation.mode === "verify"
            ? "orchestra.atlas.query.verificationRecordNote"
            : "orchestra.atlas.workspace.querySummary",
      { count: result.operation.mode === "dependents" ? result.objects.length : result.facts.length },
    ),
    facts: queryFacts(result),
    objects: result.objects.map((node) => ({ ...node, title: node.label })),
    paths: result.inclusions.map((item) => ({ objectId: item.objectId, path: item.path })),
    verdict: result.verdict
      ? {
          state:
            result.verdict.state === "proven"
              ? "supported"
              : result.verdict.state === "refuted"
                ? "refuted"
                : "abstained",
          reason: result.verdict.reason,
        }
      : undefined,
    read: queryRead(result, t),
  }
}

export function exportQuery(investigation: AtlasInvestigation) {
  const content = JSON.stringify(investigationPayload(investigation), null, 2)
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `atlas-investigation-${investigation.result.executionId.replace(/[^a-zA-Z0-9-]/g, "_")}.json`
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    // The browser starts the download asynchronously after dispatching the click.
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}
