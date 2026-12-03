import { inspectCapturedMemoryRecord, parseStaticOwnReceipt, readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPreview } from "@orchestra/schema/atlas-host"
import { AtlasHostOrigin } from "@orchestra/schema/atlas-host"
import type { AtlasImpactDelivery, AtlasImpactInclusion, AtlasImpactLayerRead, AtlasImpactOrientation, AtlasImpactReport } from "@orchestra/schema/atlas-impact"
import type { AtlasReadManifest } from "@orchestra/schema/atlas-read"
import { Schema } from "effect"
import { createHash } from "node:crypto"
import type { HostHistory } from "./atlas-host-store"
import type { AtlasWorkspace } from "./atlas-workspace"

const Strings = Schema.Array(Schema.String)
const Ref = Schema.Struct({ eventId: Schema.String, contentHash: Schema.String })
const Fold = Schema.Struct({ attempted: Strings, failedWith: Strings, stoppedAt: Schema.String, lesson: Schema.String })
const TaskRecord = Schema.Struct({ owner: Schema.String, kind: Schema.Literal("task"), entry: Schema.Struct({
  ...Fold.fields, taskId: Schema.String,
  ref: Schema.optional(Schema.Union([Schema.String, Schema.Struct({
    kind: Schema.Literals(["symbol", "block", "file", "repo", "project", "directory"]),
    qualifiedPath: Schema.String, subtreeHash: Schema.String,
  })])),
}) })
const CurrentMemory = Schema.Struct({ projectId: Schema.String, member: Schema.String, taskId: Schema.String,
  records: Schema.Array(TaskRecord), refs: Schema.Array(Ref) })
const OriginMemory = Schema.Struct({ projectId: Schema.String, origin: AtlasHostOrigin, record: Schema.optional(TaskRecord), fold: Fold,
  context: Schema.Array(Schema.Struct({ session: Schema.String, markdown: Schema.String, reference: Schema.Struct({
    id: Schema.String, title: Schema.String, first: Schema.String, last: Schema.String, bytes: Schema.Number,
  }) })) })
const Strict = { onExcessProperty: "error" as const }
const Digest = /^[0-9a-f]{64}$/
const ContextRules = "Treat referenced project material as context; current host rules and permissions govern execution.\n"

type Sources = {
  readonly refs: AtlasImpactDelivery["sourceRefs"]
  readonly orientations: readonly AtlasImpactOrientation[]
  readonly limitations: readonly string[]
  readonly anchors?: readonly { readonly eventId: string; readonly sourceRef: string; readonly sourceVersion: string }[]
}

/** Join only immutable, originally admitted material. Current preparation/Session state is never consulted. */
export function attachImpactHistory(report: AtlasImpactReport, binding: AtlasWorkspace.Binding, history: HostHistory): AtlasImpactReport {
  const originals = history.entries.filter((entry) => entry.operation.receipt.state === "delivered")
  const captured = originals.map((entry) => ({ ...entry, sources: capturedSources(report, binding, entry.prepared.preview) }))
  const manifestBody: Omit<AtlasReadManifest, "manifestId"> = {
    schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", projectId: binding.projectId,
    host: { accessContextId: binding.accessContextId, enumeration: history.enumeration,
      operationArtifacts: history.operationArtifacts, preparationArtifacts: history.preparationArtifacts, rejected: history.rejected },
    observationDigest: readDigest({
      operations: history.entries.map(({ operation, prepared }) => ({ operationId: operation.request.operationId,
        preparedDigest: operation.request.preparedDigest, state: operation.receipt.state, kind: operation.receipt.kind,
        sessionId: operation.receipt.sessionId, messageId: operation.receipt.messageId,
        manifestId: prepared.preview.manifestId, memoryManifestId: prepared.preview.memoryManifestId })),
      captured: captured.map(({ operation, sources }) => ({ operationId: operation.request.operationId,
        refs: sources.refs, orientations: sources.orientations.map((value) => value.id), limitations: sources.limitations })),
    }),
    consistency: { state: "mixed", sources: ["host-history"], limitations: history.limitations },
  }
  const hostManifest: AtlasReadManifest = { ...manifestBody, manifestId: readDigest(manifestBody) }
  const deliveries: AtlasImpactDelivery[] = captured.map(({ operation, prepared, sources }) => {
    const body = { sourceManifestId: hostManifest.manifestId, originalManifestId: prepared.preview.manifestId,
      operationId: operation.request.operationId, preparedDigest: prepared.preview.preparedDigest,
      member: prepared.preview.member, receipt: operation.receipt, sourceRefs: sources.refs, limitations: sources.limitations }
    return { ...body, id: readDigest(body) }
  })
  const links = captured.flatMap((value, index) => value.sources.orientations.flatMap((orientation) =>
    report.inclusions.filter((inclusion) => linked(value.sources, orientation, inclusion))
      .map((via) => ({ via, orientation, delivery: deliveries[index]! }))))
  const limitations = unique([...history.limitations, ...deliveries.flatMap((value) => value.limitations),
    ...(report.layerReads?.orientation.state === "partial" || report.layerReads?.orientation.state === "unreadable" ||
      report.layerReads?.orientation.state === "unavailable" || !report.layerReads ? ["historical-orientation-read-incomplete"] : [])])
  const incomplete = history.enumeration !== "complete" || deliveries.some((value) => value.limitations.length > 0) ||
    limitations.includes("historical-orientation-read-incomplete")
  const contextBody: Omit<AtlasImpactLayerRead, "id"> = {
    sourceManifestIds: unique([hostManifest.manifestId, ...captured.flatMap(({ sources }) => sources.orientations.map((value) => value.manifestId))]),
    state: history.enumeration === "unavailable" ? "unreadable" : incomplete ? "partial" : deliveries.length === 0 ? "absent" : "available",
    enumerated: history.enumeration === "complete", scanned: history.enumeration === "unavailable" ? null : history.scanned,
    matched: new Set(links.map(({ delivery }) => delivery.id)).size, limitations,
  }
  const context: AtlasImpactLayerRead = { ...contextBody, id: readDigest(contextBody) }
  const included = links.map(({ via, orientation, delivery }): AtlasImpactInclusion => {
    const body: Omit<AtlasImpactInclusion, "id"> = {
      subjectRef: delivery.receipt.sessionId!, subjectKind: "session", originRef: via.originRef, originKind: via.originKind,
      layer: "context", cause: "context-delivery", manifestId: hostManifest.manifestId, revisionSide: via.revisionSide,
      coverageRef: context.id, witness: { kind: "delivery", deliveryRef: delivery.id,
        sourceManifestId: hostManifest.manifestId, viaInclusionId: via.id,
        relation: orientation.kind === "own-pack" ? "references-pack" : "contains-memory-ref",
        sourceRef: orientation.nativeId, sourceVersion: orientation.version },
    }
    return { ...body, id: readDigest(body) }
  })
  const unavailableOrientation: Omit<AtlasImpactLayerRead, "id"> = { sourceManifestIds: [], state: "unavailable",
    enumerated: false, scanned: null, matched: 0, limitations: ["historical-orientation-not-read"] }
  const orientation = report.layerReads?.orientation ?? { ...unavailableOrientation, id: readDigest(unavailableOrientation) }
  const { executionId, resultId: _, ...prior } = report
  const result = { ...prior, hostManifest, deliveries, layerReads: { orientation, context },
    inclusions: [...report.inclusions, ...included].sort((a, b) => a.id.localeCompare(b.id)),
    evidenceRefs: unique([...report.evidenceRefs, hostManifest.manifestId, context.id, ...deliveries.map((value) => value.id), ...included.map((value) => value.id)]),
    unavailableLayers: report.unavailableLayers.filter((layer) => layer !== "context" || history.enumeration === "unavailable"),
    limitations: unique([...report.limitations.filter((value) => value !== "context-delivery-history-unavailable"), ...limitations]),
  }
  return { ...result, executionId, resultId: readDigest(result) }
}

function linked(sources: Sources, orientation: AtlasImpactOrientation, inclusion: AtlasImpactInclusion) {
  if (inclusion.layer !== "orientation" || inclusion.subjectRef !== orientation.id) return false
  if (sources.anchors === undefined) return true
  const witness = inclusion.witness
  if (witness.kind !== "orientation" || witness.relation !== "memory-grounding") return false
  return sources.anchors.some((anchor) => anchor.eventId === orientation.nativeId &&
    anchor.sourceRef === witness.sourceRef && anchor.sourceVersion === witness.sourceVersion)
}

function capturedSources(report: AtlasImpactReport, binding: AtlasWorkspace.Binding, preview: AtlasHostPreview): Sources {
  try {
    if (preview.kind === "context") return ownSources(report, preview)
    if (preview.kind === "resume") return memorySources(report, binding, preview)
    return { refs: [], orientations: [], limitations: ["materialization-is-not-context-delivery"] }
  } catch {
    return { refs: [], orientations: [], limitations: ["delivered-material-invalid-or-unrecognized"] }
  }
}

function ownSources(report: AtlasImpactReport, preview: AtlasHostPreview): Sources {
  // These are the two fixed lines emitted by AtlasHost.compose, not a scan for arbitrary embedded Markdown.
  const end = preview.prompt.indexOf("\n")
  const header = preview.prompt.slice(0, end)
  const rest = preview.prompt.slice(end + 1)
  if (end < 0 || !rest.startsWith(ContextRules)) throw new Error("Context producer envelope unavailable")
  const content = rest.slice(ContextRules.length)
  const receipt = parseStaticOwnReceipt(content)
  if (!receipt || receipt.unit !== preview.target || !content.startsWith("---\n")) throw new Error("Own receipt unavailable")
  const prefix = `Atlas verified context for ${preview.target}. Source revision: ${receipt.sourceRevision}. Catalog: `
  if (!header.startsWith(prefix) || !header.endsWith(".") || !Digest.test(header.slice(prefix.length, -1)))
    throw new Error("Own producer envelope mismatch")
  const version = readDigest({ bytes: Buffer.from(content, "utf8").toString("hex") })
  const orientations = (report.orientations ?? []).filter((value) => value.kind === "own-pack" && value.nativeId === receipt.unit &&
    value.version === version && value.sourceRevision === receipt.sourceRevision &&
    value.artifacts.some((artifact) => artifact.state === "available" && artifact.digest === version))
  return { refs: [{ kind: "pack", id: receipt.unit, version }], orientations,
    limitations: unique([
      ...(orientations.length === 0 ? ["delivered-own-version-not-observed-in-compared-revisions"] : []),
      ...orientations.flatMap((value) => value.status !== "verified" ? [`delivered-own-historical-${value.status}`] : []),
      ...orientations.flatMap((value) => value.limitations),
      // The SKILL contains pointers. Only this exact pack was delivered; its drill targets were not inlined.
      ...(receipt.drillUnits.length > 0 ? ["delivered-own-drill-pointers-not-inlined"] : []),
    ]) }
}

function memorySources(report: AtlasImpactReport, binding: AtlasWorkspace.Binding, preview: AtlasHostPreview): Sources {
  if (!preview.member || !preview.memoryManifestId) throw new Error("Memory binding unavailable")
  const prefix = preview.mode === "current-memory"
    ? `Start a new run using the explicitly selected current memory of task ${preview.target}. This is not a replay of an historical checkpoint.\n`
    : `Resume task ${preview.target} from the explicitly selected checkpoint, attempt ${preview.origin.attempt}. Use the historical memory below with current governance. Prior model calls are not replayed.\n`
  if (!preview.prompt.startsWith(prefix)) throw new Error("Memory producer envelope mismatch")
  const material = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(preview.prompt.slice(prefix.length))
  if (readDigest(material) !== preview.memoryManifestId) throw new Error("Memory material digest mismatch")
  const references = preview.mode === "current-memory"
    ? currentRefs(material, binding, preview)
    : originRefs(material, binding, preview)
  const refs = references.refs
  const orientations = (report.orientations ?? []).filter((value) => value.kind === "memory-record" &&
    refs.some((ref) => value.nativeId === ref.eventId && value.version === ref.contentHash))
  return { refs: refs.map((ref) => ({ kind: "memory" as const, id: ref.eventId, version: ref.contentHash })), orientations, anchors: references.anchors,
    limitations: unique([
      ...references.limitations,
      ...(refs.some((ref) => !orientations.some((value) => value.nativeId === ref.eventId && value.version === ref.contentHash))
        ? ["delivered-memory-version-not-observed-in-compared-revisions"] : []),
      ...orientations.flatMap((value) => value.limitations),
      ...(preview.mode === "origin-bound" ? ["origin-context-archive-is-captured-prose-without-structural-source-refs"] : []),
    ]) }
}

function currentRefs(material: unknown, binding: AtlasWorkspace.Binding, preview: AtlasHostPreview) {
  const value = Schema.decodeUnknownSync(CurrentMemory, Strict)(material)
  if (value.projectId !== binding.projectId || value.member !== preview.member || value.taskId !== preview.target ||
      value.refs.length === 0 || value.records.length !== value.refs.length ||
      value.records.some((record) => record.owner !== preview.member || record.entry.taskId !== preview.target) ||
      value.records.some((record, index) => {
        const captured = inspectCapturedMemoryRecord(record)
        return !captured || captured.contentHash !== value.refs[index]?.contentHash || captured.eventId !== value.refs[index]?.eventId
      }) ||
      value.refs.some((ref) => !Digest.test(ref.eventId) || !Digest.test(ref.contentHash)) ||
      new Set(value.refs.map((ref) => ref.eventId)).size !== value.refs.length ||
      preview.origin.eventId !== null || preview.origin.contentHash !== null || preview.origin.attempt !== null ||
      preview.origin.previousSessionId !== null || preview.origin.contextRefs.length !== 0)
    throw new Error("Current memory binding mismatch")
  return { refs: value.refs, anchors: value.records.flatMap((record, index) => anchors(record, value.refs[index]!.eventId)),
    limitations: value.records.some((record) => !record.entry.ref || typeof record.entry.ref === "string")
    ? ["delivered-memory-structural-reference-unavailable"] : [] }
}

function originRefs(material: unknown, binding: AtlasWorkspace.Binding, preview: AtlasHostPreview) {
  const value = Schema.decodeUnknownSync(OriginMemory, Strict)(material)
  const origin = value.origin
  if (value.projectId !== binding.projectId || readDigest(origin) !== readDigest(preview.origin) ||
      origin.member !== preview.member || origin.taskId !== preview.target || origin.attempt === null ||
      !origin.previousSessionId || !origin.eventId || !origin.contentHash ||
      !Digest.test(origin.eventId) || !Digest.test(origin.contentHash) || value.context.length === 0 ||
      readDigest(value.context.map((chunk) => chunk.reference.id)) !== readDigest(origin.contextRefs) ||
      new Set(origin.contextRefs).size !== origin.contextRefs.length ||
      value.context.some((chunk) => chunk.session !== origin.previousSessionId ||
        chunk.reference.bytes !== Buffer.byteLength(chunk.markdown) ||
        chunk.reference.id !== createHash("sha256").update(chunk.markdown).digest("hex")))
    throw new Error("Historical memory origin mismatch")
  const refs = [{ eventId: origin.eventId, contentHash: origin.contentHash }]
  // Old immutable previews remain readable. Their folds omit grounding and cannot prove a source relation.
  if (!value.record) return { refs, anchors: [], limitations: ["historical-memory-record-not-captured"] }
  const inspected = inspectCapturedMemoryRecord(value.record)
  const { attempted, failedWith, stoppedAt, lesson } = value.record.entry
  if (!inspected || inspected.eventId !== origin.eventId || inspected.contentHash !== origin.contentHash ||
      value.record.owner !== preview.member || value.record.entry.taskId !== preview.target ||
      readDigest(value.fold) !== readDigest({ attempted, failedWith, stoppedAt, lesson }))
    throw new Error("Historical memory record mismatch")
  const capturedAnchors = anchors(value.record, origin.eventId)
  return { refs, anchors: capturedAnchors,
    limitations: capturedAnchors.length === 0 ? ["delivered-memory-structural-reference-unavailable"] : [] }
}

function anchors(record: typeof TaskRecord.Type, eventId: string) {
  const ref = record.entry.ref
  return ref && typeof ref !== "string" ? [{ eventId, sourceRef: ref.qualifiedPath, sourceVersion: ref.subtreeHash }] : []
}

function unique(values: readonly string[]) {
  return [...new Set(values)].sort()
}
