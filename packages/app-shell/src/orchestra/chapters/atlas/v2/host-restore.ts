import type { AtlasHostOperationResult, AtlasHostPrepareInput, AtlasHostPreview } from "@orchestra/schema/atlas-host"

export function restoredPreparation(operationId: string, result: AtlasHostOperationResult): AtlasHostPrepareInput | undefined {
  if (result.state !== "ok" || result.request.operationId !== operationId || result.receipt.operationId !== operationId ||
    result.request.preparedDigest !== result.preview.preparedDigest || result.receipt.preparedDigest !== result.preview.preparedDigest ||
    result.receipt.kind !== result.preview.kind || !matchesEffect(result)) return
  const preview = result.preview
  if (preview.origin.member !== preview.member) return
  if (preview.kind !== "resume" && (preview.mode !== null || preview.memoryManifestId !== null ||
    preview.origin.taskId !== null || !withoutCheckpoint(preview.origin))) return
  if (preview.kind === "ownership") {
    if (preview.member !== null) return
    return { kind: "ownership", scope: preview.target, expectedManifestId: preview.manifestId }
  }
  if (!preview.member) return
  if (preview.kind === "context") return { kind: "context", scope: preview.target, member: preview.member, expectedManifestId: preview.manifestId }
  if (!preview.mode || !preview.memoryManifestId || !preview.origin.taskId || preview.origin.taskId !== preview.target) return
  if (preview.mode === "current-memory" && !withoutCheckpoint(preview.origin)) return
  if (preview.mode === "origin-bound" && (!preview.origin.eventId || !preview.origin.previousSessionId ||
    preview.origin.attempt === null || !preview.origin.contentHash || !preview.origin.contextRefs.length ||
    preview.origin.contextRefs.some((ref) => !ref))) return
  return { kind: "resume", mode: preview.mode, member: preview.member, taskId: preview.origin.taskId, expectedManifestId: preview.manifestId,
    ...(preview.origin.eventId ? { eventId: preview.origin.eventId } : {}),
    ...(preview.origin.attempt !== null ? { attempt: preview.origin.attempt } : {}),
    ...(preview.origin.previousSessionId ? { previousSessionId: preview.origin.previousSessionId } : {}) }
}

function withoutCheckpoint(origin: AtlasHostPreview["origin"]) {
  return origin.eventId === null && origin.attempt === null && origin.previousSessionId === null &&
    origin.contentHash === null && origin.contextRefs.length === 0
}

function matchesEffect(result: Extract<AtlasHostOperationResult, { state: "ok" }>) {
  const request = result.request
  const receipt = result.receipt
  const preview = result.preview
  if (preview.kind === "ownership") {
    if (request.destination !== "worktree" || request.start || request.model || receipt.state === "delivered" ||
      receipt.sessionId !== null || receipt.messageId !== null || receipt.started) return false
    if (receipt.state !== "materialized") return receipt.paths.length === 0
    return receipt.paths.length === preview.files.length && new Set(receipt.paths).size === receipt.paths.length &&
      new Set(preview.files.map((file) => file.path)).size === preview.files.length &&
      preview.files.every((file) => receipt.paths.includes(file.path))
  }
  if (request.destination !== "session" || preview.files.length || receipt.paths.length || receipt.state === "materialized") return false
  if (receipt.state === "delivered") return !!receipt.sessionId && !!receipt.messageId && receipt.started === request.start
  // Unknown is not delivery. Its identifiers may be planned, but they do not prove that a Session exists.
  return !receipt.started && ((receipt.sessionId === null && receipt.messageId === null) || (!!receipt.sessionId && !!receipt.messageId))
}
