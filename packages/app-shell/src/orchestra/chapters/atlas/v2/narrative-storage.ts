import { Option, Schema } from "effect"
import { unwrap } from "solid-js/store"
import { AtlasFlowDocument, AtlasProposalDocument, narrativeIssues } from "@orchestra/schema/atlas-narrative"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import type { AtlasSourceReference } from "./types"

export function readFlow(payload: unknown) {
  const value = Option.getOrUndefined(Schema.decodeUnknownOption(AtlasFlowDocument)(payload))
  return value && !narrativeIssues(value).length ? value : undefined
}
export function readProposal(payload: unknown) {
  const value = Option.getOrUndefined(Schema.decodeUnknownOption(AtlasProposalDocument)(payload))
  return value && !narrativeIssues(value).length ? value : undefined
}
export function snapshotNarrative<T extends AtlasFlowDocument | AtlasProposalDocument>(document: T): T {
  return structuredClone(unwrap(document))
}
export function narrativeSource(source: AtlasFlowDocument["sources"][number]): AtlasSourceReference {
  return {
    ...source,
    label: source.label ?? source.path ?? source.id,
    kind:
      source.kind === "code" ||
      source.kind === "knowledge" ||
      source.kind === "ownership" ||
      source.kind === "policy" ||
      source.kind === "manifest"
        ? source.kind
        : undefined,
  }
}
export async function saveNarrative(
  api: Pick<AtlasWorkspaceAPI, "list" | "save">,
  kind: "flow" | "proposal",
  document: AtlasFlowDocument | AtlasProposalDocument,
  title: string,
  executionId: string,
) {
  // A Solid store remains live while the index call is pending. Capture the
  // payload and every envelope reference before the first asynchronous boundary.
  const captured = snapshotNarrative(document)
  if ((kind === "flow") !== "steps" in captured || narrativeIssues(captured).length)
    throw new Error("Invalid Atlas narrative snapshot")
  const payload = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(JSON.stringify(captured))
  const index = await api.list()
  if (index.state !== "ok") return index
  return api.save({
    kind,
    title,
    expectedRevision: index.revision,
    payload,
    sourceRefs: captured.sources,
    manifestRefs:
      "manifest" in captured
        ? [captured.manifest.manifestId]
        : captured.manifests.map((manifest) => manifest.manifestId),
    provenance: { producer: `atlas-${kind}`, executionId },
  })
}
export function exportNarrative(kind: string, value: object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `atlas-${kind.replace(/[^a-zA-Z0-9-]/g, "_")}.json`
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}
