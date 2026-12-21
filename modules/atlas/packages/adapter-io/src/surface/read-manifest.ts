import type { AtlasSnapshot } from "./types.js"
import type { CatalogCodeRead, CatalogCodeWitness } from "./read-catalog.js"
import type { CatalogIndexRead } from "./read-catalog-index.js"
import type { StoreFiles } from "./read-store.js"
import type { readMemoryState, readOrientationState, readTerritoryState } from "./read-own-memory.js"
import { identifyReadManifest, readArtifact, readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import type { AtlasReadArtifact, AtlasReadManifest, AtlasSurfaceOptions } from "./types-read.js"

type SnapshotValues = Omit<AtlasSnapshot, "readManifest" | "readOperation" | "catalog">

export function snapshotReadManifest(input: {
  readonly repoPath: string
  readonly options: AtlasSurfaceOptions
  readonly code: CatalogCodeRead
  readonly finalCode: CatalogCodeWitness
  readonly index: CatalogIndexRead
  readonly store: StoreFiles
  readonly sources: AtlasReadSources
  readonly memory: ReturnType<typeof readMemoryState>
  readonly orientation: ReturnType<typeof readOrientationState>
  readonly territory: ReturnType<typeof readTerritoryState>
  readonly values: SnapshotValues
  readonly bootstrap: boolean
}): AtlasReadManifest {
  const artifacts = input.sources.artifacts()
  const projection = artifact(artifacts, ".atlas/projection.json")
  const staging = artifact(artifacts, ".atlas/staging.json")
  const policy = artifact(artifacts, ".atlas/policy.json")
  const casArtifacts = artifacts.filter((entry) => entry.path.startsWith(".atlas/cas/"))
  const ownership = artifacts.filter((entry) => entry.path === "OWN-SNAPSHOT.json" || entry.path === "TERRITORY-CATALOG.json" || entry.path.startsWith(".orchestra/skills/own/"))
  const policyAfter = readArtifact(input.repoPath, ".atlas/policy.json").artifact
  const changed = input.code.source.revision !== input.finalCode.source.revision || input.code.source.trackedDigest !== input.finalCode.source.trackedDigest
  const limitations = [
    // Independent domain reads are useful for inspection. They are not a transaction over one revision, and
    // neither content digests nor equal before/after HEAD observations supply that missing guarantee.
    "independent-domain-reads-not-a-single-revision-proof",
    ...(input.bootstrap ? ["atlas-store-missing"] : []),
    ...(input.options.projectId === undefined ? ["host-project-identity-unavailable"] : []),
    ...(input.options.accessContextId === undefined ? ["host-access-context-unavailable"] : []),
    ...(changed ? ["git-state-changed-during-read"] : []),
    ...(!input.code.matchesHead ? ["git-index-not-bound-to-head"] : []),
    ...(policy.digest !== policyAfter.digest || policy.state !== policyAfter.state ? ["policy-changed-during-read"] : []),
    ...(input.index.source.state === "missing" ? ["code-index-missing"] : ["code-index-source-revision-unavailable"]),
    ...(input.territory.catalog !== null && input.territory.catalog.projectId !== input.options.projectId ? ["territory-project-identity-unavailable-or-mismatched"] : []),
    ...(input.values.own === null ? ["own-snapshot-missing"] : ["own-snapshot-not-host-verified"]),
    ...artifacts.filter((entry) => entry.state !== "available").map((entry) => `${entry.state}:${entry.path}`),
    ...(input.memory.rejected + input.orientation.rejected > 0 ? ["memory-or-orientation-records-rejected"] : []),
    ...(input.memory.unreadable || input.orientation.unreadable ? ["memory-or-orientation-unreadable"] : []),
  ]
  // `project` is a display basename; relabeling or moving an otherwise identical project does not re-identify it.
  const { project, ...observation } = input.values
  return identifyReadManifest({
    schemaVersion: 1,
    canonicalization: "atlas-read-tuples-v1",
    projectId: input.options.projectId ?? null,
    code: input.code.source,
    index: input.index.source,
    knowledge: {
      projection: { ...projection, generation: generation(input.store.projection.gen), sourceRevision: sourceRevision(input.store.projection.builtAt) },
      staging: { ...staging, generation: generation(input.store.staging.gen), sourceRevision: sourceRevision(input.store.staging.builtAt) },
      casDigest: readDigest(casArtifacts),
      casArtifacts,
      readMode: "inspection",
    },
    ownership: {
      catalogVersion: input.territory.catalog?.catalogVersion ?? null,
      catalogProjectId: input.territory.catalog?.projectId ?? null,
      snapshot: input.values.own?.snapshot ?? null,
      sourceRevision: input.values.own?.sourceRevision ?? null,
      artifacts: ownership,
      verification: "not-performed",
    },
    memory: {
      digest: readDigest({ memory: input.memory.digest, orientation: input.orientation.digest }),
      eventIds: input.memory.eventIds,
      orientationEventIds: input.orientation.eventIds,
      rejected: input.memory.rejected + input.orientation.rejected,
      unreadable: input.memory.unreadable || input.orientation.unreadable,
    },
    policy: {
      digest: readDigest({ scopes: input.values.policy, t0Keywords: input.values.t0Keywords, artifact: policy }),
      artifact: policy,
      accessContextId: input.options.accessContextId ?? null,
    },
    observationDigest: readDigest(observation),
    consistency: { state: "mixed", sources: ["code", "index", "knowledge", "ownership", "memory", "policy"], limitations },
  })
}

function artifact(artifacts: readonly AtlasReadArtifact[], path: string): AtlasReadArtifact {
  return artifacts.find((entry) => entry.path === path) ?? { path, state: "missing", digest: null, bytes: null }
}

function generation(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function sourceRevision(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}
