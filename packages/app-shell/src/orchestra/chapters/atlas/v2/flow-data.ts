import type { AtlasFlowDocument } from "@orchestra/schema/atlas-narrative"
import type { useLanguage } from "@/context/language"
import type { createWorkspaceModel } from "./model"

const IO = "modules/atlas/packages/adapter-io/src/"
const FLOWS = [
  {
    id: "fact-to-context",
    name: "fact",
    paths: [
      IO + "governed-emit.ts",
      IO + "governed-promote.ts",
      IO + "own-export.ts",
      "packages/core/src/atlas-host.ts",
    ],
    actions: ["facts", "review", "ownership", "activity"],
  },
  {
    id: "code-to-review",
    name: "change",
    paths: [
      "modules/atlas/packages/grounding/src/freshness.ts",
      IO + "surface/review.ts",
      IO + "review-decide.ts",
      IO + "own-export.ts",
    ],
    actions: ["explore", "review", "facts", "ownership"],
  },
  {
    id: "ownership-to-publication",
    name: "ownership",
    paths: [
      IO + "compose.ts",
      IO + "own-export.ts",
      IO + "surface/workspace-own.ts",
      "packages/core/src/atlas-host.ts",
    ],
    actions: ["ownership", "ownership", "ownership", "activity"],
  },
  {
    id: "checkpoint-to-session",
    name: "memory",
    paths: [
      IO + "memory-emit.ts",
      IO + "respawn-brief.ts",
      "packages/core/src/atlas-host-memory.ts",
      "packages/core/src/atlas-host.ts",
    ],
    actions: ["memory", "memory", "memory", "activity"],
  },
] as const

export function atlasFlows(
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>,
  t: ReturnType<typeof useLanguage>["t"],
) {
  if (!workspace.nodes.has("packages/app-shell/src/orchestra/chapter-route.tsx")) return []
  return FLOWS.map((flow) => {
    const sources = flow.paths.map((path) => {
      const node = workspace.nodes.get(path)
      return node ? workspace.source(node) : { id: `declaration:${path}`, label: path, path, kind: "code" as const }
    })
    const document: AtlasFlowDocument = {
      schemaVersion: 1,
      title: t(`orchestra.atlas.narrative.flow.${flow.name}.title`),
      classification: "explanatory",
      origin: { producer: "atlas-orchestra-guides", version: "1" },
      manifest: workspace.manifest,
      sources,
      evidenceRefs: [],
      steps: flow.paths.map((path, index) => ({
        id: `${flow.id}:${index + 1}`,
        objectId: path,
        title: t(`orchestra.atlas.narrative.flow.${flow.name}.step${index + 1}.title` as Parameters<typeof t>[0]),
        explanation: t(`orchestra.atlas.narrative.flow.${flow.name}.step${index + 1}.text` as Parameters<typeof t>[0]),
        sourceRefs: [sources[index].id],
        next: index < flow.paths.length - 1 ? [`${flow.id}:${index + 2}`] : [],
        action: flow.actions[index],
      })),
    }
    return { id: flow.id, description: t(`orchestra.atlas.narrative.flow.${flow.name}.description`), document }
  })
}
