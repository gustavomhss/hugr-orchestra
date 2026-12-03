import { Schema } from "effect"
import type { useLanguage } from "@/context/language"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import {
  captureInvestigation,
  investigationPayload,
  queryRead,
  savedQuery,
  type AtlasInvestigation,
} from "./query-data"

export async function saveInvestigation(
  api: Pick<AtlasWorkspaceAPI, "list" | "save">,
  investigation: AtlasInvestigation,
  title: string,
  t: ReturnType<typeof useLanguage>["t"],
) {
  const captured = captureInvestigation(
    investigation.result,
    investigation.question,
    investigation.previous,
    investigation.schemaVersion,
  )
  const payload = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(
    JSON.stringify(investigationPayload(captured)),
  )
  if (!savedQuery(payload)) throw new Error("Atlas investigation references are inconsistent")
  const sourceRefs = queryRead(captured.result, t).sources.map((source) => ({ ...source }))
  if (captured.previous?.artifactId)
    sourceRefs.push({
      id: captured.previous.artifactId,
      label: captured.previous.executionId,
      manifestId: captured.previous.manifestId,
    })
  const manifestRefs = [
    ...new Set([captured.result.manifest.manifestId, ...(captured.previous ? [captured.previous.manifestId] : [])]),
  ]
  const index = await api.list()
  if (index.state !== "ok") return index
  return api.save({
    kind: "investigation",
    title,
    expectedRevision: index.revision,
    payload,
    sourceRefs,
    manifestRefs,
    normalizedOperation: captured.result.identity.operation,
    provenance: { producer: "atlas-query", executionId: captured.result.executionId },
  })
}
