import {
  OWN_ARTIFACT_ROOT,
  OWN_COVERAGE_PATH,
  OWN_SNAPSHOT_PATH,
  materializeStaticOwn,
  parseOwnSnapshot,
  staticOwnArtifactPath,
  verifyHostContext,
} from "@atlas/retrieval"
import type { OwnSnapshot, OwnSnapshotUnit, StaticOwnArtifact } from "@atlas/retrieval"
import { readTerritoryState } from "./read-own-memory.js"
import { readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import type { ImpactEntry } from "./impact-revision.js"
import type { ImpactOrientationCapture, ImpactOrientationSource } from "./impact-orientation-types.js"

/** Historical Own is read from the snapshot oracle and exact tracked projections, never today's composer. */
export function captureImpactOwn(
  directory: string,
  entries: ReadonlyMap<string, ImpactEntry>,
  sources: AtlasReadSources,
  projectId: string | undefined,
): ImpactOrientationCapture {
  const paths = [...entries.keys()].filter((path) => path.startsWith(`${OWN_ARTIFACT_ROOT}/`)).sort()
  const snapshotRead = sources.read(OWN_SNAPSHOT_PATH)
  const snapshot = snapshotRead.bytes === undefined ? undefined : parseOwnSnapshot(snapshotRead.bytes.toString("utf8"))
  if (snapshotRead.bytes !== undefined && snapshot === undefined) sources.invalid(OWN_SNAPSHOT_PATH)
  const catalog = readTerritoryState(directory, sources).catalog
  sources.read(OWN_COVERAGE_PATH)
  paths.forEach((path) => sources.read(path))
  const records = snapshot?.units ?? []
  records.forEach((entry) => sources.read(staticOwnArtifactPath(entry.unit.id)))
  const artifacts = () =>
    sources
      .artifacts()
      .filter(
        (artifact) =>
          artifact.path === OWN_SNAPSHOT_PATH ||
          artifact.path === "TERRITORY-CATALOG.json" ||
          artifact.path.startsWith(`${OWN_ARTIFACT_ROOT}/`),
      )
  const foreign = catalog !== null && projectId !== undefined && catalog.projectId !== projectId
  const verification =
    snapshot === undefined || projectId === undefined || catalog === null
      ? undefined
      : verifyHostContext({
          projectId,
          catalog,
          snapshotContent: snapshotRead.bytes!.toString("utf8"),
          files: [...new Set([OWN_COVERAGE_PATH, ...paths.filter((path) => path.endsWith("/SKILL.md"))])].flatMap(
            (path) => {
              const read = sources.read(path)
              return read.bytes === undefined ? [] : [{ path, content: read.bytes.toString("utf8") }]
            },
          ),
          currentBlobs: Object.fromEntries(
            [...entries.values()]
              .filter((entry) => entry.mode === "100644" || entry.mode === "100755")
              .map((entry) => [entry.path, entry.oid]),
          ),
        })
  const limitations = [
    ...(snapshotRead.artifact.state !== "missing" && snapshot === undefined ? ["historical-own-snapshot-invalid"] : []),
    ...(snapshot === undefined && paths.length > 0 ? ["historical-own-oracle-unavailable"] : []),
    ...(foreign ? ["historical-own-project-mismatch"] : []),
    ...(records.length > 0 && (!projectId || catalog === null) ? ["historical-own-project-binding-unverified"] : []),
    ...(verification?.status === "HOLD" ? [`historical-own-verification:${verification.reason}`] : []),
  ]
  const captured =
    snapshot === undefined || foreign
      ? []
      : records.map((entry) => captureUnit(entry, snapshot, entries, sources, verification?.status))
  const observed = artifacts()
  return {
    sources: captured,
    artifacts: observed,
    scanned: Math.max(records.length, paths.filter((path) => path.endsWith("/SKILL.md")).length),
    partial:
      limitations.length > 0 ||
      captured.some((item) => item.value.status !== "verified") ||
      observed.some((artifact) => artifact.state === "unreadable" || artifact.state === "invalid"),
    unreadable: observed.some((artifact) => artifact.state === "unreadable"),
    limitations,
    ownership: {
      catalogVersion: catalog?.catalogVersion ?? null,
      catalogProjectId: catalog?.projectId ?? null,
      snapshot: snapshot?.snapshot ?? null,
      sourceRevision: snapshot?.sourceRevision ?? null,
      artifacts: observed,
      // This manifest describes an inspection; a verified unit below is not host admission.
      verification: "not-performed",
    },
  }
}

function captureUnit(
  entry: OwnSnapshotUnit,
  snapshot: OwnSnapshot,
  entries: ReadonlyMap<string, ImpactEntry>,
  sources: AtlasReadSources,
  verification: "READY" | "HOLD" | undefined,
): ImpactOrientationSource {
  const path = staticOwnArtifactPath(entry.unit.id)
  const artifact = sources.read(path)
  const expected = project(entry, snapshot)
  const sourceDrift = Object.entries(entry.sourceBlobs)
    .filter(([source, blob]) => {
      const actual = entries.get(source)
      return actual?.oid !== blob || (actual.mode !== "100644" && actual.mode !== "100755")
    })
    .map(([source]) => source)
  const exact = expected !== undefined && artifact.bytes?.toString("utf8") === expected.content
  const limitations = [
    ...(!expected ? ["historical-own-pack-invalid"] : []),
    ...(artifact.artifact.state === "missing" ? ["historical-own-skill-missing"] : []),
    ...(artifact.bytes !== undefined && !exact ? ["historical-own-skill-mismatch"] : []),
    ...sourceDrift.map((source) => `historical-own-source-drift:${source}`),
    ...(verification === undefined ? ["historical-own-project-binding-unverified"] : []),
    ...(verification === "HOLD" ? ["historical-own-verification-hold"] : []),
    ...(expected?.receipt.factIds.length ? ["own-fact-content-version-unavailable"] : []),
    ...(expected?.receipt.drillUnits.length ? ["own-drill-reference-not-inline"] : []),
    ...(entry.pack.pullReachable.length ? ["own-pull-reachable-not-inline"] : []),
    ...(entry.pack.manifest.pointers.length ? ["own-availability-pointers-not-inline"] : []),
    ...(entry.pack.manifest.truncated || entry.pack.advisoryDropped > 0 ? ["own-composition-truncated"] : []),
  ].sort()
  const status =
    verification === "HOLD" ||
    !expected ||
    sourceDrift.length > 0 ||
    (artifact.bytes !== undefined && !exact) ||
    artifact.artifact.state === "unreadable"
      ? "hold"
      : verification === "READY"
        ? "verified"
        : "parsed"
  return {
    value: {
      kind: "own-pack",
      nativeId: entry.unit.id,
      version: artifact.artifact.digest ?? readDigest(entry),
      sourceRevision: snapshot.sourceRevision,
      artifacts: [sources.read(OWN_SNAPSHOT_PATH).artifact, artifact.artifact],
      status,
      limitations,
    },
    refs: [
      ...Object.entries(entry.sourceBlobs).map(([id, version]) => ({
        kind: "code" as const,
        id,
        version,
        relation: "source-anchor" as const,
      })),
      ...(expected?.receipt.factIds ?? []).map((id) => ({
        kind: "fact" as const,
        id,
        version: null,
        relation: "fact-reference" as const,
      })),
      ...(expected?.receipt.drillUnits ?? []).map((id) => ({
        kind: "own-pack" as const,
        id,
        version: null,
        relation: "pack-composition" as const,
      })),
    ],
  }
}

/** A malformed nested pack is retained as HOLD; it never turns a readable revision into no history. */
function project(entry: OwnSnapshotUnit, snapshot: OwnSnapshot): StaticOwnArtifact | undefined {
  try {
    return materializeStaticOwn({
      ...entry,
      snapshot: snapshot.snapshot,
      sourceRevision: snapshot.sourceRevision,
      graphCoverage: "COMPLETE",
    })
  } catch {
    return undefined
  }
}
