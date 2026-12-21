import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { openSurface } from "@orchestra/atlas-boundary/surface"
import { AtlasFlowDocument, narrativeIssues } from "@orchestra/schema/atlas-narrative"
import { Schema } from "effect"
import { createAtlasModel } from "../atlas-model"
import type { AtlasSnapshot } from "../atlas-types"
import { atlasFlows } from "./flow-data"
import { createWorkspaceModel } from "./model"

// Bind the four explanatory guides to the native catalogue of the actual checkout.
// No store install, indexing, fake snapshot, or source-file replacement is performed.
// This establishes source identity, not a runtime execution trace or dependency proof.
test("all four Orchestra guides bind sixteen steps to real native catalogue objects and sources", () => {
  const checkout = resolve(import.meta.dir, "../../../../../../..")
  const snapshot = openSurface(checkout, { accessContextId: "atlas-ci-read-only-guides" }).snapshot()
  if (snapshot.state !== "ok") throw new Error("The actual checkout has no readable Atlas store for guide binding")
  // Exercise the JSON transport shape consumed by the client, whose arrays are mutable after parsing.
  const wire: AtlasSnapshot = JSON.parse(JSON.stringify(snapshot))
  const workspace = createWorkspaceModel(createAtlasModel(wire), (key) => key)
  if (!workspace) throw new Error("Native catalogue and read identity did not agree")
  const guides = atlasFlows(workspace, (key) => String(key))
  expect(guides.map((guide) => guide.id)).toEqual([
    "fact-to-context",
    "code-to-review",
    "ownership-to-publication",
    "checkpoint-to-session",
  ])
  expect(guides.flatMap((guide) => guide.document.steps)).toHaveLength(16)
  expect(snapshot.readManifest.code?.revision).toBeTruthy()
  const bindings = guides.map((guide) => {
    const document = Schema.decodeUnknownSync(AtlasFlowDocument)(guide.document)
    expect(narrativeIssues(document)).toEqual([])
    expect(document.classification).toBe("explanatory")
    expect(document.evidenceRefs).toEqual([])
    expect(document.manifest.manifestId).toBe(snapshot.readManifest.manifestId)
    expect(document.steps).toHaveLength(4)
    const sources = new Map(document.sources.map((source) => [source.id, source]))
    const steps = document.steps.map((step) => {
      const node = snapshot.catalog.nodes.find((node) => node.id === step.objectId)
      expect(node).toMatchObject({ kind: "file", tracked: true, path: step.objectId })
      expect(step.sourceRefs).toHaveLength(1)
      const source = sources.get(step.sourceRefs[0])
      expect(source).toMatchObject({
        id: step.objectId,
        path: step.objectId,
        kind: "code",
        manifestId: snapshot.readManifest.manifestId,
        revision: snapshot.readManifest.code?.revision,
      })
      expect(source?.id.startsWith("declaration:")).toBe(false)
      expect(step.action).toBeTruthy()
      const bytes = readFileSync(resolve(checkout, step.objectId))
      expect(bytes.byteLength).toBeGreaterThan(0)
      return {
        step: step.id,
        object: step.objectId,
        source,
        bytes: bytes.byteLength,
        workingTreeSha256: createHash("sha256").update(bytes).digest("hex"),
      }
    })
    return { id: guide.id, classification: document.classification, steps }
  })
  // Bun CI does not upload its generic evidence directory; retain the binding receipt in the job log.
  console.info(
    `ATLAS_GUIDE_BINDING_RECEIPT ${JSON.stringify({
      schemaVersion: 1,
      corpus: "actual-repository-checkout",
      readOnly: true,
      ciTargetSHA: process.env.GITHUB_SHA ?? null,
      revision: snapshot.readManifest.code?.revision,
      manifestId: snapshot.readManifest.manifestId,
      coverage: snapshot.catalog.coverage.classification,
      limit:
        "Explanatory source binding only; working-tree hashes are observations, not historical source attestations or execution receipts.",
      bindings,
    })}`,
  )
})
